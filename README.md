# Deepal S07 card for Home Assistant

An animated dashboard card for a Deepal S07: plug and charging state, locks, boot, lights, cabin heating and tyre pressures.

Install through HACS as a custom repository (type: Dashboard), then add a card:

```yaml
type: custom:deepal-hero-card
outside_temp: sensor.your_outdoor_temperature
```

Every entity can be overridden in the card config. Car images were generated for this project.
