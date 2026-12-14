const thresholds = {
  airConditionerCelsius: 28,
  sprinklerMoisture: 300,
  lampLightLevel: 500,
};

function decideAutomation({ heat, moisture, light }) {
  return {
    airConditioner: {
      on: Number.isFinite(heat) ? heat >= thresholds.airConditionerCelsius : null,
      reading: Number.isFinite(heat) ? heat : null,
      threshold: thresholds.airConditionerCelsius,
    },
    sprinkler: {
      on: Number.isFinite(moisture)
        ? moisture <= thresholds.sprinklerMoisture
        : null,
      reading: Number.isFinite(moisture) ? moisture : null,
      threshold: thresholds.sprinklerMoisture,
    },
    lamp: {
      on: Number.isFinite(light) ? light <= thresholds.lampLightLevel : null,
      reading: Number.isFinite(light) ? light : null,
      threshold: thresholds.lampLightLevel,
    },
  };
}

module.exports = { decideAutomation, thresholds };
