"""Stateful time-dependent environmental trajectory generator for 6 grain storage scenarios."""

import math
import random
from typing import Any, Dict, Optional

from app.simulator import SCENARIO_SPECS


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def initial_simulator_state(
    scenario_key: str,
    *,
    is_hermetic: bool = True,
    initial_moisture_pct: Optional[float] = None,
) -> Dict[str, float]:
    """Initialize realistic starting environmental parameters for a scenario."""
    if scenario_key not in SCENARIO_SPECS:
        raise ValueError(f"Unsupported simulation scenario: {scenario_key}")

    base_moisture = initial_moisture_pct if initial_moisture_pct is not None else 12.4
    base_moisture = _clamp(float(base_moisture), 8.0, 22.0)

    if scenario_key == "hermetic_seal_failure":
        # Starts in a previously sealed low-O2 state so seal breach is observable
        return {
            "temperature_c": 23.5,
            "relative_humidity_pct": 56.0,
            "grain_moisture_pct": base_moisture,
            "co2_ppm": 2400.0,
            "oxygen_pct": 9.5 if is_hermetic else 19.5,
        }

    if scenario_key == "fungal_risk":
        return {
            "temperature_c": 26.0,
            "relative_humidity_pct": 68.0,
            "grain_moisture_pct": max(base_moisture, 13.8),
            "co2_ppm": 780.0,
            "oxygen_pct": 18.0 if is_hermetic else 20.6,
        }

    return {
        "temperature_c": 22.2,
        "relative_humidity_pct": 55.0,
        "grain_moisture_pct": base_moisture,
        "co2_ppm": 580.0,
        "oxygen_pct": 19.2 if is_hermetic else 20.8,
    }


def step_simulator_state(
    scenario_key: str,
    prev_state: Dict[str, Any],
    *,
    tick_index: int,
    is_hermetic: bool = True,
    rng: Optional[random.Random] = None,
) -> Dict[str, float]:
    """Advance environmental variables by one realistic time step."""
    if scenario_key not in SCENARIO_SPECS:
        raise ValueError(f"Unsupported simulation scenario: {scenario_key}")

    rand = rng or random.Random()
    temp = float(prev_state.get("temperature_c", 22.2))
    rh = float(prev_state.get("relative_humidity_pct", 55.0))
    moisture = float(prev_state.get("grain_moisture_pct", 12.4))
    co2 = float(prev_state.get("co2_ppm", 580.0))
    o2 = float(prev_state.get("oxygen_pct", 19.2 if is_hermetic else 20.8))

    # Mild smooth diurnal wave for ambient influence
    diurnal = 0.15 * math.sin(tick_index * 0.25)

    if scenario_key == "normal_storage":
        temp += 0.08 * (22.0 - temp) + diurnal + rand.gauss(0, 0.08)
        moisture += 0.05 * (12.2 - moisture) + rand.gauss(0, 0.03)
        rh += 0.10 * (54.5 - rh) + rand.gauss(0, 0.35)
        co2_target = 750.0 if is_hermetic else 480.0
        co2 += 0.08 * (co2_target - co2) + rand.gauss(0, 12.0)
        o2_target = 14.5 if is_hermetic else 20.8
        o2 += 0.04 * (o2_target - o2) + rand.gauss(0, 0.05)

    elif scenario_key == "increasing_moisture":
        moisture_step = 0.16 if moisture < 18.5 else 0.02
        moisture += moisture_step + rand.gauss(0, 0.03)
        # Equilibrium RH rises with grain moisture
        target_rh = _clamp(42.0 + (moisture - 10.0) * 4.6, 45.0, 88.0)
        rh += 0.22 * (target_rh - rh) + rand.gauss(0, 0.4)
        temp += 0.06 * (24.5 - temp) + diurnal * 0.5 + rand.gauss(0, 0.08)
        co2 += (35.0 if moisture > 14.5 else 12.0) + rand.gauss(0, 15.0)
        o2_target = 16.0 if is_hermetic else 20.6
        o2 += 0.03 * (o2_target - o2) + rand.gauss(0, 0.05)

    elif scenario_key == "temperature_spike":
        # Sigmoidal / asymptotic rise toward a localized hotspot (~39 C)
        spike_rate = 0.58 if temp < 36.0 else 0.14
        temp += spike_rate * ((39.5 - temp) / 14.0 + 0.35) + rand.gauss(0, 0.12)
        rh += 0.15 * (63.0 - rh) + rand.gauss(0, 0.4)
        moisture += 0.02 * (13.2 - moisture) + rand.gauss(0, 0.03)
        co2 += 45.0 + rand.gauss(0, 18.0)
        o2 -= (0.06 if is_hermetic else 0.01) + rand.gauss(0, 0.03)

    elif scenario_key == "fungal_risk":
        temp += 0.15 * (30.8 - temp) + diurnal * 0.4 + rand.gauss(0, 0.1)
        moisture += 0.14 * (16.8 - moisture) + rand.gauss(0, 0.04)
        rh += 0.18 * (81.0 - rh) + rand.gauss(0, 0.45)
        co2 += (75.0 if rh > 72.0 else 30.0) + rand.gauss(0, 20.0)
        o2 -= (0.10 if is_hermetic else 0.02) + rand.gauss(0, 0.04)

    elif scenario_key == "pest_activity":
        # Biological respiration signature: strong CO2 rise, localized warmth, O2 drop
        temp += 0.14 * (31.5 - temp) + rand.gauss(0, 0.1)
        moisture += 0.04 * (13.8 - moisture) + rand.gauss(0, 0.03)
        rh += 0.12 * (66.0 - rh) + rand.gauss(0, 0.4)
        co2 += 130.0 + rand.gauss(0, 25.0)
        o2 -= (0.18 if is_hermetic else 0.04) + rand.gauss(0, 0.04)

    elif scenario_key == "hermetic_seal_failure":
        # Rapid equilibration with ambient air: O2 rebounds toward 20.9%, CO2 vents out
        o2 += 0.25 * (20.9 - o2) + rand.gauss(0, 0.06)
        co2 += 0.20 * (450.0 - co2) + rand.gauss(0, 15.0)
        rh += 0.16 * (74.0 - rh) + rand.gauss(0, 0.45)
        moisture += 0.08 * (15.2 - moisture) + rand.gauss(0, 0.03)
        temp += 0.10 * (25.5 - temp) + diurnal + rand.gauss(0, 0.08)

    return {
        "temperature_c": round(_clamp(temp, -10.0, 65.0), 2),
        "relative_humidity_pct": round(_clamp(rh, 5.0, 99.0), 2),
        "grain_moisture_pct": round(_clamp(moisture, 4.0, 35.0), 2),
        "co2_ppm": round(_clamp(co2, 350.0, 25000.0), 1),
        "oxygen_pct": round(_clamp(o2, 0.5, 21.0), 2),
    }
