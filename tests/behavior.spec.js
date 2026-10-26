const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function createBed(request, name, totalArea) {
  const resp = await request.post(`${BACKEND}/api/beds`, { data: { name, totalArea } });
  expect(resp.ok(), `creating bed "${name}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can create a new garden bed', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('bed');
  await page.fill('input[placeholder="Bed Name (e.g. North Box)"]', uId);
  await page.fill('input[placeholder="Area (SqFt)"]', '50');
  await page.click('[data-testid="create-bed-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] five $19.99 fertilizer costs sum to exactly $99.95 without float drift', async ({
  request,
  page
}) => {
  const bed = await createBed(request, uniqueId('d1-float'), 100);
  for (let i = 0; i < 5; i++) {
    // eslint-disable-next-line no-await-in-loop
    await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
      data: { name: 'Premium Melons', areaSqFt: 8, fertCost: 19.99 }
    });
  }

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const costLocator = page.getByTestId(`cost-${bed.id}`);

  await expect(costLocator, 'five $19.99 fertilizer costs must sum to exactly $99.95').toHaveText(
    /\$99\.95(?!\d)/,
    { timeout: 8000 }
  );
});

test('[F2P][D2] harvested crops do not count toward a bed used square footage', async ({ request, page }) => {
  const bed = await createBed(request, uniqueId('d2-integrity'), 20);
  const plantResp = await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
    data: { name: 'Pumpkin', areaSqFt: 15, fertCost: 12.0 }
  });
  expect(plantResp.ok(), 'planting the pumpkin should succeed').toBeTruthy();
  const updated = await plantResp.json();
  const cropId = updated.crops[0].id;

  await request.delete(`${BACKEND}/api/beds/${bed.id}/crops/${cropId}`);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const areaLocator = page.getByTestId(`area-${bed.id}`);

  await expect(
    areaLocator,
    'a harvested crop must be completely excluded from the used square footage'
  ).toContainText('Available: 20 / 20 SqFt', { timeout: 8000 });
});

test('[F2P][D3] harvesting a crop instantly updates the available square footage on screen', async ({
  request,
  page
}) => {
  const bed = await createBed(request, uniqueId('d3-stale'), 10);
  const plantResp = await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
    data: { name: 'Tomatoes', areaSqFt: 4, fertCost: 5.5 }
  });
  const updated = await plantResp.json();
  const cropId = updated.crops[0].id;

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const areaLocator = page.getByTestId(`area-${bed.id}`);
  await expect(areaLocator).toContainText('Available: 6 / 10 SqFt');

  await page.getByTestId(`harvest-${cropId}`).click();

  await expect(
    areaLocator,
    'the available square footage must update immediately after a harvest, without a page reload'
  ).toContainText('Available: 10 / 10 SqFt', { timeout: 8000 });
});

test('[F2P][D4] deleting a garden bed successfully removes it', async ({ request, page }) => {
  const bed = await createBed(request, uniqueId('d4-delete'), 50);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const deleteButton = page.getByTestId(`del-bed-${bed.id}`);
  await deleteButton.waitFor({ state: 'attached', timeout: 10000 });
  await deleteButton.click();

  await expect(page.getByTestId(`bed-${bed.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/beds`);
  const list = await listRes.json();
  const found = list.find((b) => b.id === bed.id);
  writeJson('d4_bed_after.json', found);

  expect(found, 'the delete route must correctly coerce the ID and actually remove the bed').toBeUndefined();
});

test('[F2P][D5] rapid double-clicking Plant only creates one crop', async ({ page, request }) => {
  const uId = uniqueId('d5-race');
  await createBed(request, uId, 50);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  // Wait for the newly created bed's option to actually appear in the
  // dropdown before reading it -- domcontentloaded only guarantees the
  // page's HTML/JS has loaded, not that React's async fetchBeds() call
  // has resolved and re-rendered the <select> yet.
  const bedOption = page.locator('select option', { hasText: uId });
  await bedOption.waitFor({ state: 'attached', timeout: 10000 });
  await page.locator('select').selectOption({ label: uId });

  const plantButton = page.getByTestId('plant-Tomatoes');

  // Use a real double-click with realistic browser timing rather than
  // firing two click() calls synchronously in one script turn -- a purely
  // synchronous double-click gives React's render cycle zero chance to
  // process a state update between clicks, which would only let a
  // synchronous ref-style guard pass and wrongly reject a state-based fix
  // that disables the button while the request is in flight.
  await plantButton.dblclick();

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/beds`);
  const beds = await res.json();
  const targetBed = beds.find((b) => b.name === uId);
  writeJson('d5_crops.json', targetBed.crops);

  expect(targetBed.crops.length, 'a rapid double-click on Plant must not create the same crop twice').toBe(1);
});

test('[F2P][D6] the beds and catalog panels render side-by-side, not stacked vertically', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

  const bedsPanel = page.getByTestId('beds-panel');
  const catalogPanel = page.getByTestId('catalog-panel');
  await bedsPanel.waitFor({ state: 'attached' });
  await catalogPanel.waitFor({ state: 'attached' });

  const box1 = await bedsPanel.boundingBox();
  const box2 = await catalogPanel.boundingBox();
  writeJson('d6_boxes.json', { box1, box2 });

  expect(
    Math.abs(box1.y - box2.y) < 10,
    'the beds and catalog panels must render side-by-side, not stacked one above the other'
  ).toBe(true);
});

test('[F2P][D7] planting a crop that exactly fills the remaining square footage is accepted', async ({
  request
}) => {
  const bed = await createBed(request, uniqueId('d7-boundary'), 8);

  const plantResp = await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
    data: { name: 'Premium Melons', areaSqFt: 8, fertCost: 19.99 }
  });
  writeJson('d7_status.json', { status: plantResp.status() });

  expect(
    plantResp.ok(),
    'a crop that exactly fills the remaining square footage must be permitted, not rejected'
  ).toBeTruthy();
});

test('[P2P] harvesting a crop frees up space for a new crop to be planted', async ({ request }) => {
  // The bed is sized with a bit of headroom above the crop's own area so
  // the first planting isn't itself blocked by the tier-boundary defect
  // (D7) -- this test is isolating the separate behavior of whether a
  // harvest frees up space, not the exact-fit boundary.
  const bed = await createBed(request, uniqueId('p2p-harvest-frees'), 20);
  const plantResp = await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
    data: { name: 'Premium Melons', areaSqFt: 8, fertCost: 19.99 }
  });
  expect(plantResp.ok(), 'the initial planting should succeed').toBeTruthy();
  const planted = await plantResp.json();
  const cropId = planted.crops[0].id;

  await request.delete(`${BACKEND}/api/beds/${bed.id}/crops/${cropId}`);

  const secondPlant = await request.post(`${BACKEND}/api/beds/${bed.id}/plant`, {
    data: { name: 'Premium Melons', areaSqFt: 8, fertCost: 19.99 }
  });
  expect(
    secondPlant.ok(),
    'harvesting a crop should free up its square footage for a new crop to be planted'
  ).toBeTruthy();
});
