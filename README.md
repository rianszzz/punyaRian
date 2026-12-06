# BreathSafe

**A Clip-On Personal PM2.5 Monitor for Online Motorcycle-Taxi Drivers**

STACK 2026 (GDGoC ITB) · Team: **Mirja Batagor Phd** · Case 2: Stronger Communities and Everyday Services

BreathSafe samples air near a rider's face, shows one of three LED bands (green, yellow, red), and logs each shift on the rider's phone. A red band prompts the rider to check the mask at the next safe stop. Shift logs stay on the phone unless the rider opts in to share an anonymous time-band summary.

> **Status (semifinal):** software-first. The Android PWA runs on a **simulated** Bluetooth feed. The clip-on hardware unit is **not built yet** and is planned for the Final Day build if the team is selected. BreathSafe is not a medical device.

## What works now and what does not

| Item | Status |
| --- | --- |
| PWA: live reading, shift log, shift summary, on-screen band | Working on **simulated data** (labelled in the app) |
| Band logic (ISPU: green ≤ 15.5, yellow 15.6–55.4, red ≥ 55.5 µg/m³) | Implemented on simulated data |
| Mask-check prompt at safe stops | Designed; live stream not yet tested |
| Humidity correction | Method chosen, **not fitted** to our data; sample data only |
| Opt-in anonymous community summary | **Simulated**; not live |
| Clip-on unit (PMS5003, AHT20, nRF52840, LEDs, blower, battery pack) | **Not built**; planned for Final Day |
| Usability, comfort and reference tests | **Planned, not run** |

## Demo access

- Live PWA (simulated data): breathsafe.web.id/
- Live PWA Mockup (simulated data): https://breathsafe-virid.vercel.app/
- Design gallery (11 screens): https://breathsafe-virid.vercel.app/design-gallery.html
- Use an Android phone with Chrome. Web Bluetooth is only needed once the hardware unit exists; the semifinal demo uses the simulated feed.
- No account or login is needed.

## Setup

**Supported environment:** Android Chrome for the PWA; a current desktop browser also works for the simulated feed. Node.js `<ADD VERSION>` for local development.

```bash
git clone https://github.com/websoftindonesia/breathsafe.git
cd breathsafe
# <ADD install and run commands, e.g. npm install && npm run dev>
```

**Dependencies:** `<ADD from package.json>`. Third-party libraries keep their own licences, listed below.

**Secrets:** no API keys or credentials are committed. Use a local `.env` file (git-ignored) if one is ever needed.

## Planned hardware (Final Day, not built)

PMS5003 particle sensor, 5 V blower, AHT20 temperature and humidity sensor, Seeed XIAO nRF52840 (BLE) with three LEDs, 5,000 mAh Li-Po pack worn at the waist. The schematic and bill of materials will be added after the build.

## Data and privacy

Fields: PM2.5 and PM10, temperature, humidity, timestamp, and optional location. Everything is stored on the rider's phone. Nothing leaves it unless the rider opts in to share an anonymous time-band summary (planned). Demos use synthetic or consented data. We follow Indonesian Personal Data Protection Law No. 27 of 2022.

## AI assistance disclosure

| Tool | Role |
| --- | --- |
| Claude (Anthropic) | Brainstorming and critique against the STACK 2026 handbook; editing and condensing the proposal text; first draft of the architecture diagram; checking battery-runtime arithmetic. `<ADD any code assistance, or state "no AI-generated code" if true>` |
| Claude Motion (Anthropic) | Motion graphics and transitions for the team video |

The team reviews, tests and can explain everything submitted, including AI-assisted parts.

## Third-party resources

- Web Bluetooth API (browser standard)
- Humidity-correction approach adapted from Barkjohn, Gantt and Clements (2021), *Atmospheric Measurement Techniques* 14(6), refitted on our own data
- DLH DKI station DKI_PM25_21 (RSUD Tanjung Priok) as a reference for comparison only
- Open-source libraries and firmware cores: `<LIST each with its licence>`

## Versions

| Version | Description |
| --- | --- |
| Semifinal (30 Nov 2026) | PWA on simulated feed |
| Starting commit (planned 16 Dec 2026) | `<ADD tag or commit hash>` |
| Final version (19 Dec 2026, if selected) | `<ADD at cutoff>`, with a summary of Final Day changes |

## Team contributions

| Member | Contribution |
| --- | --- |
| Mochamad Triandra Andantyo (Leader) | Technical design, repository, PWA prototype; next: clip-on unit and PWA connection |
| Mirza Danisywar Noor Wahyu | Proposal formatting and editing, user validation, team video |
| Muhamad Fauzan Al Farikhi | Proposal text, literature evidence, interview and survey documentation; next: test documentation |
| Muhammad Fawwaz Rayyan Khalish | PWA with the leader, video storyboard; next: hardware unit and blower measurements |

## Known limitations

- Simulated data and mockups are labelled as such; planned features are not presented as completed.
- LED bands follow the national ISPU PM2.5 categories, which are 24-hour averages, so on one-minute readings they are an awareness aid, not a health classification. On bad-air days the LED will often be red.
- Survey (N = 45) and interviews (6) are small, non-representative samples.

## Licence

MIT License, copyright held by the team. See `LICENSE`.
