# Deepal S07 Card for Home Assistant

Created by **Paul Whittle** ([@ItsJustPW](https://github.com/ItsJustPW)).

I built this because I wanted my Changan Deepal S07 to look as good in Home Assistant as it does on the drive. It is two dashboard cards in one package: an animated picture of the car that reflects what it is really doing, and a live map with trip history.

## What you get

### `deepal-hero-card`: the animated car

- Shows the car unplugged, plugged in, or charging, with light flowing along the cable and the charge rate in kW while it charges
- Door handles pop out when the car is unlocked
- The boot opens and closes in stages rather than snapping
- Heat rises from the roof when the cabin is pre-warming
- Headlight and tail light glow when the lights are on
- One-tap controls along the top: lock, cabin climate, steering wheel heating and both front seat heaters
- Status icons for defrost, lights and boot, shown only when active
- A larger, labelled layout on desktop and tablet screens
- Battery, range, inside and outside temperature, and tyre pressures
- Sized to work properly on a phone

### `deepal-map-card`: live map and trips

- Street, dark and satellite maps, with no account or API key needed
- The car glides between position updates and turns to face its direction of travel
- A list of trips by day, week or month, with time, distance and average speed
- Pick a trip and drag the timeline to move the car along the route, or press play
- Trip lines are snapped to the roads, so they follow the route you drove instead of cutting corners
- Bad GPS fixes are ignored: if a position would need an impossible speed to reach, the card keeps the last good one and waits for the next
- It stores nothing itself. History comes from Home Assistant, and it never looks back more than 31 days

## Colours

Every UK paint colour is included, and the car on your dashboard will match the one on your drive.

| Setting | Options |
|---|---|
| `exterior_color` | `sunset_orange` (default), `comet_white`, `eclipse_black`, `lunar_grey`, `nebula_green` |
| `interior_color` | `orange` (default), `black`, `white` |

The exterior colour changes every view of the car. The interior colour shows through the glass roof on the map marker. The side view has tinted windows, so the interior looks the same there.

You can pick both from dropdowns in the card's visual editor, or set them in YAML.

## Install

Home Assistant 2026.11 or newer (Marketplace):

1. Go to **Settings > Marketplace**
2. Open the three-dot menu and choose **Custom repositories**
3. Add `https://github.com/ItsJustPW/ha-deepal-card` with the type **Dashboard**
4. Find **Deepal S07 Card** and choose **Download**
5. Refresh your browser or app

On older versions, the same steps work in HACS.

## Use

```yaml
type: custom:deepal-hero-card
exterior_color: sunset_orange
interior_color: orange
outside_temp: sensor.your_outdoor_temperature
```

```yaml
type: custom:deepal-map-card
mode: trips            # or "live" for the compact map only
entity: device_tracker.outside_deepal_location
exterior_color: sunset_orange
interior_color: orange
snap_to_roads: true    # set to false to keep trips on your own system
```

### Maps

Street and Dark use OpenStreetMap's free tiles, and Satellite uses Esri. No account is needed. OpenStreetMap asks every site to identify itself, so the card sends your Home Assistant address (the site name only, never the page) with each map tile request.

To use another map provider, such as one you have an API key for, add its tile addresses:

```yaml
type: custom:deepal-map-card
tile_url: https://example.com/street/{z}/{x}/{y}.png?key=YOUR_KEY
tile_url_dark: https://example.com/dark/{z}/{x}/{y}.png?key=YOUR_KEY   # optional
tile_attribution: © Example Maps © OpenStreetMap contributors
```

Without `tile_url_dark`, the Dark map is a darkened version of the street map.

### Road snapping and privacy

To draw lines along the roads, the card sends coordinates to the public [OSRM](https://project-osrm.org) routing server: a trip's coordinates when you open it, and the last few positions of the live trail while the car is moving and the map is open. Nothing else about you or your car is included. If you would rather not share that, set `snap_to_roads: false` and trips are drawn as straight lines between fixes. You can also point `routing_url` at your own OSRM server.

### Smoother live tracking

The Deepal integration updates once a minute. For smoother movement while driving, add an automation that presses the integration's "Refresh vehicle data" button every 10 seconds while the car is switched on and unplugged. This is an unofficial use of the car's cloud service, so keep the interval sensible.

### Entities

The defaults match the Deepal and Ohme integrations as they are named on my system. Override any of them on the hero card if yours differ:

| Option | Default |
|---|---|
| `charger` | `sensor.ohme_home_pro_status` |
| `power` | `sensor.ohme_home_pro_power` |
| `lock` | `lock.outside_deepal_doors` |
| `boot` | `binary_sensor.outside_deepal_trunk_open` |
| `battery` | `sensor.outside_deepal_battery` |
| `range` | `sensor.deepal_range` |
| `inside_temp` | `sensor.outside_deepal_inside_temperature` |
| `outside_temp` | none |
| `climate` | `climate.outside_deepal_cabin_climate` |
| `wheel_heat` | `switch.outside_deepal_steering_wheel_heating` |
| `defrost` | `binary_sensor.outside_deepal_defrost_on` |
| `lights` | `binary_sensor.outside_deepal_position_lamp_on` |
| `tyre_front` | `sensor.deepal_tyre_front_left` |
| `tyre_rear` | `sensor.deepal_tyre_rear_left` |

The charger sensor is expected to report `unplugged`, `plugged_in` or `charging`.

## Good to know

- Trip history depends on how long your Home Assistant recorder keeps data. The default is 10 days.
- The map loads its tiles from OpenStreetMap and Esri, and the map library from jsDelivr, so it needs an internet connection. Road data for snapping is © OpenStreetMap contributors.
- The car images were generated with AI for this project. They are illustrations, not official photography.

## Credit and licence

Copyright © 2026 Paul Whittle ([@ItsJustPW](https://github.com/ItsJustPW)).

This card is free to use. Two conditions:

- **Keep the credit.** If you share it or change it, my name and the licence stay with it.
- **Do not sell it.** No commercial use, on its own or as part of something else.

The full terms are the [PolyForm Noncommercial 1.0.0](LICENSE) licence.

If you like it, a star on GitHub helps other owners find it. Found a bug or have an idea? Please [open an issue](https://github.com/ItsJustPW/ha-deepal-card/issues).

This is a personal project. It is not affiliated with or endorsed by Changan, Deepal or Ohme.
