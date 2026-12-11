"""Online ML inference and agronomic risk assessment engine (Module 7).

Loads pre-trained model artifacts once at startup/first call — never retrains
on incoming readings. Combines trained ML model probabilities with configurable
grain-specific thresholds and temporal anomaly detection.
"""

from dataclasses import dataclass
from datetime import date, datetime, timezone
from functools import lru_cache
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np

from app.core.config import get_settings

DEFAULT_THRESHOLDS: Dict[str, float] = {
    "safe_moisture_max_pct": 13.0,
    "warning_moisture_pct": 14.5,
    "critical_moisture_pct": 16.0,
    "safe_rh_max_pct": 65.0,
    "warning_rh_pct": 72.0,
    "safe_temp_max_c": 25.0,
    "warning_temp_c": 30.0,
}


@dataclass(frozen=True)
class LoadedArtifacts:
    fungal_bundle: Dict[str, Any]
    pest_bundle: Dict[str, Any]
    forecast_bundle: Dict[str, Any]
    anomaly_bundle: Dict[str, Any]
    evaluation_report: Dict[str, Any]


@lru_cache(maxsize=1)
def get_loaded_artifacts() -> LoadedArtifacts:
    """Load pre-trained joblib models and evaluation metadata from disk."""
    settings = get_settings()
    artifact_dir = Path(settings.ml_artifact_dir)
    if not artifact_dir.is_absolute():
        artifact_dir = Path(__file__).resolve().parents[2] / artifact_dir

    fungal_bundle = joblib.load(artifact_dir / "fungal_risk_model_v1.joblib")
    pest_bundle = joblib.load(artifact_dir / "pest_risk_model_v1.joblib")
    forecast_bundle = joblib.load(artifact_dir / "temp_forecast_model_v1.joblib")
    anomaly_bundle = joblib.load(artifact_dir / "anomaly_detector_v1.joblib")
    report_path = artifact_dir / "model_evaluation_report.json"
    report = json.loads(report_path.read_text(encoding="utf-8")) if report_path.exists() else {}

    return LoadedArtifacts(
        fungal_bundle=fungal_bundle,
        pest_bundle=pest_bundle,
        forecast_bundle=forecast_bundle,
        anomaly_bundle=anomaly_bundle,
        evaluation_report=report,
    )


def _score_to_level(score: float) -> str:
    if score >= 0.80:
        return "Critical"
    if score >= 0.58:
        return "High"
    if score >= 0.34:
        return "Moderate"
    return "Low"


def _compute_exposure_days(storage_date_val: Any, recorded_at_val: Any) -> float:
    try:
        if isinstance(storage_date_val, str):
            s_date = date.fromisoformat(storage_date_val[:10])
        elif isinstance(storage_date_val, date):
            s_date = storage_date_val
        else:
            return 1.0

        if isinstance(recorded_at_val, str):
            r_dt = datetime.fromisoformat(recorded_at_val.replace("Z", "+00:00"))
        elif isinstance(recorded_at_val, datetime):
            r_dt = recorded_at_val
        else:
            r_dt = datetime.now(timezone.utc)

        days = (r_dt.date() - s_date).days
        return float(max(0, days))
    except Exception:
        return 1.0


def run_inference(
    *,
    reading: Dict[str, Any],
    recent_history: List[Dict[str, Any]],
    batch: Dict[str, Any],
    unit: Dict[str, Any],
    thresholds: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run fungal risk, pest risk, anomaly detection, and short-horizon temp forecast."""
    artifacts = get_loaded_artifacts()
    cfg = {**DEFAULT_THRESHOLDS, **(thresholds or {})}

    temp = float(reading["temperature_c"])
    rh = float(reading["relative_humidity_pct"])
    moisture = float(reading["grain_moisture_pct"])
    co2 = float(reading["co2_ppm"])
    oxygen = float(reading["oxygen_pct"]) if reading.get("oxygen_pct") is not None else None
    is_hermetic = bool(unit.get("is_hermetic", True))

    # Build chronological recent window (excluding current reading if present)
    prior = [r for r in recent_history if r.get("id") != reading.get("id")]
    prior_temps = [float(r["temperature_c"]) for r in prior[:6]]
    prior_rhs = [float(r["relative_humidity_pct"]) for r in prior[:6]]

    temp_window = [temp] + prior_temps
    rh_window = [rh] + prior_rhs
    temp_rolling = float(np.mean(temp_window))
    tempsd = float(np.std(temp_window)) if len(temp_window) > 1 else 0.25
    rhsd = float(np.std(rh_window)) if len(rh_window) > 1 else 0.30

    prev_reading = prior[0] if prior else None
    temp_delta = temp - float(prev_reading["temperature_c"]) if prev_reading else 0.0
    moisture_delta = moisture - float(prev_reading["grain_moisture_pct"]) if prev_reading else 0.0
    co2_delta = co2 - float(prev_reading["co2_ppm"]) if prev_reading else 0.0
    o2_delta = (
        oxygen - float(prev_reading["oxygen_pct"])
        if (oxygen is not None and prev_reading and prev_reading.get("oxygen_pct") is not None)
        else 0.0
    )

    exposure_days = _compute_exposure_days(batch.get("storage_date"), reading.get("recorded_at"))
    period_idx = 0.0 if exposure_days < 15 else (1.0 if exposure_days < 45 else 2.0)

    # 1. Fungal Growth Risk: ML microclimate classifier + grain-specific moisture/RH/temp rules
    # Clamp temperature to the USDA 28264451 incubator envelope [24.5, 33.0] C to avoid
    # out-of-distribution linear extrapolation at cool storage temperatures.
    temp_for_ml = float(np.clip(temp, 24.5, 33.0))
    fungal_X = np.array([[temp_for_ml, rh, tempsd, rhsd, period_idx]], dtype=float)
    fungal_ml_prob = float(artifacts.fungal_bundle["model"].predict_proba(fungal_X)[0, 1])

    safe_m = float(cfg["safe_moisture_max_pct"])
    warn_m = float(cfg["warning_moisture_pct"])
    crit_m = float(cfg["critical_moisture_pct"])
    safe_rh = float(cfg["safe_rh_max_pct"])
    warn_rh = float(cfg["warning_rh_pct"])
    safe_t = float(cfg["safe_temp_max_c"])
    warn_t = float(cfg["warning_temp_c"])

    moisture_factor = np.clip((moisture - safe_m) / max(0.5, crit_m - safe_m), 0.0, 1.0)
    rh_factor = np.clip((rh - safe_rh) / max(5.0, 85.0 - safe_rh), 0.0, 1.0)
    temp_factor = np.clip((temp - 18.0) / max(5.0, warn_t - 18.0), 0.0, 1.0)
    co2_factor = np.clip((co2 - 900.0) / 3000.0, 0.0, 1.0)

    agronomic_fungal = float(
        0.45 * moisture_factor + 0.30 * rh_factor + 0.15 * temp_factor + 0.10 * co2_factor
    )
    # Biological inhibition guard: when grain is dry (<= safe_m) and RH <= safe_rh,
    # fungi cannot proliferate rapidly regardless of microclimate classifier baseline.
    permissiveness = 0.25 if (moisture <= safe_m and rh <= safe_rh) else 1.0
    fungal_score = round(
        float(np.clip((0.30 * fungal_ml_prob * permissiveness) + (0.70 * agronomic_fungal), 0.0, 1.0)),
        4,
    )
    fungal_level = _score_to_level(fungal_score)

    # 2. Pest Activity Risk: ML pest environmental model + respiration indicators
    pest_X = np.array([[temp, temp_rolling, temp_delta, exposure_days]], dtype=float)
    pest_ml_prob = float(artifacts.pest_bundle["model"].predict_proba(pest_X)[0, 1])

    respiration_factor = np.clip((co2 - 1000.0) / 4000.0, 0.0, 1.0)
    o2_drawdown_factor = (
        np.clip((18.0 - oxygen) / 10.0, 0.0, 1.0)
        if (oxygen is not None and not is_hermetic)
        else 0.0
    )
    pest_score = round(
        float(np.clip(0.55 * pest_ml_prob + 0.35 * respiration_factor + 0.10 * o2_drawdown_factor, 0.0, 1.0)),
        4,
    )
    pest_level = _score_to_level(pest_score)

    # 3. Short-horizon temperature forecast
    forecast_temp = round(float(artifacts.forecast_bundle["model"].predict(pest_X)[0]), 2)

    # 4. Anomaly Detection (IsolationForest + temporal change rules)
    anom_X = np.array([[temp, rh, moisture, co2]], dtype=float)
    iso_pred = int(artifacts.anomaly_bundle["model"].predict(anom_X)[0])
    iso_score = float(-artifacts.anomaly_bundle["model"].decision_function(anom_X)[0])

    anomalies: List[Dict[str, Any]] = []
    if prev_reading and abs(temp_delta) >= 2.5:
        anomalies.append({
            "anomaly_type": "sudden_temperature_change",
            "severity": "High" if abs(temp_delta) >= 4.0 else "Moderate",
            "anomaly_score": round(abs(temp_delta), 4),
            "detector_name": "temporal_delta_rule",
            "details_json": {"temp_delta_c": round(temp_delta, 2), "current_temp_c": temp},
        })
    if prev_reading and moisture_delta >= 0.6:
        anomalies.append({
            "anomaly_type": "unexpected_moisture_increase",
            "severity": "High" if moisture_delta >= 1.2 else "Moderate",
            "anomaly_score": round(moisture_delta, 4),
            "detector_name": "temporal_delta_rule",
            "details_json": {"moisture_delta_pct": round(moisture_delta, 2), "current_moisture_pct": moisture},
        })
    if (prev_reading and co2_delta >= 220.0) or co2 >= 3000.0:
        anomalies.append({
            "anomaly_type": "unusual_co2_elevation",
            "severity": "Critical" if co2 >= 5000.0 else "High",
            "anomaly_score": round(max(co2_delta, co2 / 1000.0), 4),
            "detector_name": "temporal_delta_rule",
            "details_json": {"co2_ppm": co2, "co2_delta_ppm": round(co2_delta, 1)},
        })
    if is_hermetic and prev_reading and o2_delta >= 1.2 and (oxygen or 0) >= 15.0:
        anomalies.append({
            "anomaly_type": "hermetic_seal_oxygen_rebound",
            "severity": "High",
            "anomaly_score": round(o2_delta, 4),
            "detector_name": "hermetic_seal_rule",
            "details_json": {"oxygen_pct": oxygen, "o2_delta_pct": round(o2_delta, 2)},
        })
    if iso_pred == -1:
        anomalies.append({
            "anomaly_type": "abnormal_multivariate_reading",
            "severity": "High" if iso_score > 0.15 else "Moderate",
            "anomaly_score": round(iso_score, 4),
            "detector_name": "isolation_forest_v1.0.0",
            "details_json": {
                "temperature_c": temp,
                "relative_humidity_pct": rh,
                "grain_moisture_pct": moisture,
                "co2_ppm": co2,
            },
        })

    # 5. Explainable contributing factors
    factors: List[Dict[str, Any]] = []
    if moisture > warn_m:
        factors.append({
            "factor": "grain_moisture_pct",
            "value": moisture,
            "threshold": warn_m,
            "impact": "high",
            "explanation": f"Grain moisture ({moisture}%) exceeds warning threshold ({warn_m}%) for {batch.get('grain_type', 'grain')}.",
        })
    elif moisture > safe_m:
        factors.append({
            "factor": "grain_moisture_pct",
            "value": moisture,
            "threshold": safe_m,
            "impact": "moderate",
            "explanation": f"Grain moisture ({moisture}%) is above safe storage target ({safe_m}%).",
        })

    if rh >= warn_rh:
        factors.append({
            "factor": "relative_humidity_pct",
            "value": rh,
            "threshold": warn_rh,
            "impact": "high",
            "explanation": f"Interstitial relative humidity ({rh}%) favors fungal spore germination (>={warn_rh}%).",
        })

    if temp >= warn_t:
        factors.append({
            "factor": "temperature_c",
            "value": temp,
            "threshold": warn_t,
            "impact": "high",
            "explanation": f"Grain temperature ({temp}°C) is within elevated thermal range for biological activity.",
        })

    if co2 >= 1500.0:
        factors.append({
            "factor": "co2_ppm",
            "value": co2,
            "threshold": 1500.0,
            "impact": "high",
            "explanation": f"Elevated CO2 ({co2} ppm) indicates potential microbial or insect respiration.",
        })

    if not factors:
        factors.append({
            "factor": "environmental_envelope",
            "value": moisture,
            "threshold": safe_m,
            "impact": "low",
            "explanation": "Moisture, temperature, humidity, and CO2 remain within baseline safe storage ranges.",
        })

    factors.append({
        "factor": "ml_model_signals",
        "value": round(fungal_ml_prob, 3),
        "threshold": 0.5,
        "impact": "info",
        "explanation": (
            f"ML sub-scores — Fungal microclimate classifier: {fungal_ml_prob:.2f}; "
            f"Pest thermal suitability classifier: {pest_ml_prob:.2f}; "
            f"Next-interval temperature forecast: {forecast_temp}°C."
        ),
    })

    return {
        "fungal_risk_level": fungal_level,
        "fungal_risk_score": fungal_score,
        "pest_risk_level": pest_level,
        "pest_risk_score": pest_score,
        "anomaly_detected": len(anomalies) > 0,
        "anomalies": anomalies,
        "contributing_factors": factors,
        "predicted_next_temp_c": forecast_temp,
        "model_version": "ensemble-v1.0.0",
        "assessment_method": "ml_plus_agronomic_thresholds",
        "uncertainty_note": (
            "Environmental readings and ML scores indicate potential fungal or pest risk only "
            "and do not confirm biological contamination or infestation."
        ),
    }
