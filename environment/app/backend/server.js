const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let beds = [];
let nextBedId = 1;
let nextCropId = 1;

function findBed(id) {
  return beds.find((b) => b.id === id) || null;
}

function enrichBed(bed) {
  let usedArea = 0;
  let rawFertCost = 0;
  bed.crops.forEach((crop) => {
    usedArea += crop.areaSqFt;
    if (!crop.harvested) {
      rawFertCost += crop.fertCost;
    }
  });
  const estFertilizerCost = Math.floor(rawFertCost * 100) / 100;
  return { ...bed, usedArea, estFertilizerCost, availableArea: bed.totalArea - usedArea, crops: bed.crops.filter((c) => !c.harvested) };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/beds', (req, res) => {
  res.json(beds.map(enrichBed));
});

app.post('/api/beds', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const totalArea = Number(req.body.totalArea);
  if (!name || !Number.isFinite(totalArea) || totalArea <= 0) {
    return res.status(400).json({ error: 'name and a positive total area are required' });
  }
  const newBed = { id: nextBedId++, name, totalArea, crops: [] };
  beds.push(newBed);
  res.status(201).json(enrichBed(newBed));
});

app.delete('/api/beds/:id', (req, res) => {
  const id = req.params.id;
  const index = beds.findIndex((b) => b.id === id);
  if (index === -1) {
    return res.status(404).json({ error: `no bed with id ${id}` });
  }
  beds.splice(index, 1);
  res.status(200).json({ deleted: true, id });
});

app.post('/api/beds/:id/plant', (req, res) => {
  const id = Number(req.params.id);
  const bed = findBed(id);
  if (!bed) {
    return res.status(404).json({ error: `no bed with id ${id}` });
  }
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const areaSqFt = Number(req.body.areaSqFt);
  const fertCost = Number(req.body.fertCost);
  if (!name || !Number.isFinite(areaSqFt) || areaSqFt <= 0 || !Number.isFinite(fertCost) || fertCost < 0) {
    return res.status(400).json({ error: 'name, a positive area, and a non-negative fertilizer cost are required' });
  }

  const activeCrops = bed.crops.filter((c) => !c.harvested);
  const usedArea = activeCrops.reduce((sum, c) => sum + c.areaSqFt, 0);
  const available = bed.totalArea - usedArea;

  if (areaSqFt >= available) {
    return res.status(400).json({ error: 'not enough area available in this bed' });
  }

  const newCrop = { id: nextCropId++, name, areaSqFt, fertCost, harvested: false };
  bed.crops.push(newCrop);
  res.status(201).json(enrichBed(bed));
});

app.delete('/api/beds/:bedId/crops/:cropId', (req, res) => {
  const bedId = Number(req.params.bedId);
  const cropId = Number(req.params.cropId);
  const bed = findBed(bedId);
  if (!bed) {
    return res.status(404).json({ error: `no bed with id ${bedId}` });
  }
  const crop = bed.crops.find((c) => c.id === cropId);
  if (!crop) {
    return res.status(404).json({ error: `no crop with id ${cropId}` });
  }
  crop.harvested = true;
  res.status(200).json(enrichBed(bed));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`PlotMaster backend listening on port ${PORT}`);
});

module.exports = app;
