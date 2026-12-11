"""Scientifically grounded scenario definitions for the Virtual Sensor Simulator.

All simulator outputs are synthetic time-series data for testing and demonstration
and are strictly tagged with source='simulated'. Simulator logic is kept completely
independent of ML inference logic.
"""

from dataclasses import dataclass
from typing import Dict


@dataclass(frozen=True)
class ScenarioSpec:
    key: str
    display_name: str
    description: str
    default_interval_sec: int = 5


SCENARIO_SPECS: Dict[str, ScenarioSpec] = {
    "normal_storage": ScenarioSpec(
        key="normal_storage",
        display_name="Normal Hermetic Storage",
        description="Stable low-moisture hermetic storage with gradual O2 depletion and mild CO2 stabilization.",
    ),
    "increasing_moisture": ScenarioSpec(
        key="increasing_moisture",
        display_name="Increasing Moisture Ingress",
        description="Gradual rise in grain moisture and interstitial relative humidity indicating moisture ingress.",
    ),
    "temperature_spike": ScenarioSpec(
        key="temperature_spike",
        display_name="Localized Temperature Spike",
        description="Rapid hotspot heating inside the grain mass with thermal lag.",
    ),
    "fungal_risk": ScenarioSpec(
        key="fungal_risk",
        display_name="Fungal-Risk Environmental Conditions",
        description="Sustained warm temperature, elevated moisture, and high RH favorable to mold growth.",
    ),
    "pest_activity": ScenarioSpec(
        key="pest_activity",
        display_name="Possible Pest-Activity Indicators",
        description="Elevated CO2 respiration combined with localized warmth and O2 drawdown.",
    ),
    "hermetic_seal_failure": ScenarioSpec(
        key="hermetic_seal_failure",
        display_name="Hermetic Seal Failure",
        description="Loss of anaerobic seal causing oxygen rebound toward ~20.9% and ambient humidity equilibration.",
    ),
}
