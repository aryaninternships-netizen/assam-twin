---
title: Assam Twin
emoji: 🗺️
colorFrom: gray
colorTo: blue
sdk: static
app_file: index.html
pinned: false
---

# Assam Twin (experimental)

A copy of Assam 3D with analysis views. Open any district. A bar at the top switches the view:

- **Standard**: the 3D model, plus live weather and river-flow readings (Open-Meteo, GloFAS model data, not gauges).
- **Clay**: a plain massing model (shape only, no colours).
- **Flood depth**: water seen by Sentinel-1 radar on each 2022 pass. Depth uses the FwDET method on FABDEM 30 m. Also shows people and buildings in the water, and each river's GloFAS level that day. Only districts with radar water maps show this: `district.html?d=nalbari&look=depth`.
- **Point cloud**: a LiDAR-style class view. It is built from free data (FABDEM, ESA WorldCover, building footprints, OSM). It is not a LiDAR survey.

Every number names its source. Where modelling was done (water threshold, FwDET depth, building heights), the panel says who did it. Flood depths from a 30 m DEM are rough.
