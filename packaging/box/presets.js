// Box presets in millimeters. Inner dimensions = usable interior volume.
// material_thickness is the corrugate / cardboard / ply stock the laser cuts.
// LightBurn layer colors: red = cut-through, blue = score, black = engrave.
module.exports = {
  units: "mm",
  materialThicknessMm: 3,
  kerfMm: 0.15,
  layers: {
    cut: "#ff0000",
    score: "#0000ff",
    engrave: "#000000",
  },
  presets: [
    { name: "S", innerLMm: 120, innerWMm: 90, innerHMm: 50 },
    { name: "M", innerLMm: 200, innerWMm: 150, innerHMm: 80 },
    { name: "L", innerLMm: 280, innerWMm: 200, innerHMm: 120 },
    { name: "XL", innerLMm: 360, innerWMm: 260, innerHMm: 160 },
  ],
};
