import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

const CATALOG = [
  { name: 'Tomatoes', areaSqFt: 4, fertCost: 5.5 },
  { name: 'Carrots', areaSqFt: 2, fertCost: 2.25 },
  { name: 'Pumpkin', areaSqFt: 15, fertCost: 12.0 },
  { name: 'Premium Melons', areaSqFt: 8, fertCost: 19.99 }
];

export default function App() {
  const [beds, setBeds] = useState([]);
  const [form, setForm] = useState({ name: '', totalArea: '' });
  const [selectedBed, setSelectedBed] = useState('');
  const [error, setError] = useState('');

  const fetchBeds = useCallback(async () => {
    setBeds(await api.getBeds());
  }, []);

  useEffect(() => {
    fetchBeds().catch((e) => setError(e.message));
  }, [fetchBeds]);

  async function handleCreateBed(e) {
    e.preventDefault();
    setError('');
    try {
      await api.createBed(form.name, form.totalArea);
      setForm({ name: '', totalArea: '' });
      await fetchBeds();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteBed(id) {
    setError('');
    try {
      await api.deleteBed(id);
      await fetchBeds();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePlantCrop(cropData) {
    setError('');
    if (!selectedBed) {
      setError('Select a bed first');
      return;
    }
    try {
      await api.plantCrop(selectedBed, cropData);
      await fetchBeds();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleHarvestCrop(bedId, cropId) {
    setError('');
    try {
      await api.harvestCrop(bedId, cropId);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <div className="header-bar">
        <h1 style={{ margin: 0 }}>PlotMaster Garden Planner</h1>
      </div>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <div className="dashboard-grid">
        <div className="panel" data-testid="beds-panel">
          <h2 style={{ marginTop: 0 }}>Garden Beds</h2>

          <form onSubmit={handleCreateBed} style={{ marginBottom: '20px' }}>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Bed Name (e.g. North Box)"
              required
              style={{ width: '200px' }}
            />
            <input
              value={form.totalArea}
              onChange={(e) => setForm({ ...form, totalArea: e.target.value })}
              type="number"
              placeholder="Area (SqFt)"
              required
              style={{ width: '100px' }}
            />
            <button type="submit" data-testid="create-bed-btn">
              Add Bed
            </button>
          </form>

          {beds.length === 0 && <p style={{ color: '#6b7280' }}>No garden beds created yet.</p>}

          {beds.map((bed) => (
            <div key={bed.id} className="bed-card" data-testid={`bed-${bed.id}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                <h3 style={{ margin: 0 }}>{bed.name}</h3>
                <button
                  className="btn-danger btn-small"
                  onClick={() => handleDeleteBed(bed.id)}
                  data-testid={`del-bed-${bed.id}`}
                >
                  Delete
                </button>
              </div>

              <div style={{ fontSize: '14px', marginBottom: '10px', color: '#4b5563' }}>
                <span data-testid={`area-${bed.id}`} style={{ marginRight: '15px', fontWeight: 'bold' }}>
                  Available: {bed.availableArea} / {bed.totalArea} SqFt
                </span>
                <span data-testid={`cost-${bed.id}`}>Est. Fertilizer: ${bed.estFertilizerCost.toFixed(2)}</span>
              </div>

              <div>
                {bed.crops.map((crop) => (
                  <div key={crop.id} className="crop-row" data-testid={`crop-${crop.id}`}>
                    <span>
                      {crop.name} ({crop.areaSqFt} SqFt)
                    </span>
                    <button
                      className="btn-small btn-danger"
                      onClick={() => handleHarvestCrop(bed.id, crop.id)}
                      data-testid={`harvest-${crop.id}`}
                    >
                      Harvest
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="panel" data-testid="catalog-panel">
          <h2 style={{ marginTop: 0 }}>Plant Catalog</h2>
          <div style={{ marginBottom: '15px' }}>
            <label style={{ fontWeight: 'bold', marginRight: '10px' }}>Select Target Bed:</label>
            <select
              value={selectedBed}
              onChange={(e) => setSelectedBed(e.target.value)}
              style={{ padding: '8px', border: '1px solid #d1d5db', borderRadius: '4px' }}
            >
              <option value="">-- Choose a Bed --</option>
              {beds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            {CATALOG.map((item) => (
              <div key={item.name} className="catalog-item">
                <div>
                  <div style={{ fontWeight: 'bold' }}>{item.name}</div>
                  <div style={{ fontSize: '12px', color: '#6b7280' }}>
                    Requires {item.areaSqFt} SqFt | ${item.fertCost.toFixed(2)} Fert.
                  </div>
                </div>
                <button
                  className="btn-small"
                  onClick={() => handlePlantCrop(item)}
                  data-testid={`plant-${item.name.replace(/\s+/g, '')}`}
                >
                  Plant
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
