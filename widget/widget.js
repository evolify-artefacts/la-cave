// La Cave : une icône d'appli. Toucher le widget ouvre La Cave.
const APP = "https://evolify-artefacts.github.io/la-cave/";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const GROUND = { light: "#A3112F", dark: "#5C0B1E" }, INK = "#FFF8EC", GOLD = "#FFDF9E", NIGHT = "#2A0610";
const SPADE = [["M", 0.5, 0.02], ["C", 0.38, 0.22, 0.06, 0.38, 0.06, 0.62], ["C", 0.06, 0.8, 0.3, 0.86, 0.45, 0.72], ["C", 0.44, 0.84, 0.4, 0.92, 0.32, 0.98], ["L", 0.68, 0.98], ["C", 0.6, 0.92, 0.56, 0.84, 0.55, 0.72], ["C", 0.7, 0.86, 0.94, 0.8, 0.94, 0.62], ["C", 0.94, 0.38, 0.62, 0.22, 0.5, 0.02], ["Z"]];
// Le jeton : huit marques ivoire entre deux filets, le pique au centre.
const chip = (D, color = INK) => { const w = D * 0.17, d = D - w, step = Math.PI * d / 16, e = Math.max(1.5, D * 0.03);
  return ZStack({ width: D, height: D, label: "Jeton de poker", accentable: true },
    Circle({ width: d, height: d, stroke: color, lineWidth: w, dash: [step, step], lineCap: "butt" }),
    Circle({ width: D - e, height: D - e, stroke: color, lineWidth: e }), Circle({ width: D - 2 * w, height: D - 2 * w, stroke: color, lineWidth: e }),
    Path({ d: SPADE, width: D * 0.34, height: D * 0.36, fill: color })); };
const name = (font, o = {}) => Text("La Cave", { font, weight: "bold", color: INK, lineLimit: 1, ...o });
const sub = (font, o = {}) => Text("Poker entre potes", { font, color: GOLD, lineLimit: 1, ...o });
const open = () => HStack({ height: 40, maxWidth: "infinity", background: INK, clip: "capsule" }, Text("Ouvrir", { font: 15, weight: "semibold", color: NIGHT, lineLimit: 1 }));

// Les raccourcis ouvrent directement la bonne page de l'appli.
const PLATE = { light: "#7D0A22", dark: "#430614" }, TILES = [["Table", "play", "table"], ["Stats", "chart-bar", "classement"], ["Comptes", "wallet", "comptes"], ["Album", "camera", "album"]];
const tile = ([word, icon, hash]) => Link(APP + "#" + hash, VStack({ maxWidth: "infinity", height: 64, spacing: 2, background: PLATE, cornerRadius: 10 }, Icon(icon, { font: 28, style: "fill", color: GOLD }), Text(word, { font: 13, weight: "semibold", color: INK, lineLimit: 1 })));

widget = {
  layout: 2,
  initialState: {},
  render(ctx) {
    const f = ctx.family, base = { containerBackground: { linear: [GROUND, GROUND] }, tint: GOLD, color: INK, padding: 4, ...FULL };
    if (f === "small") return VStack({ ...base, spacing: 6 }, Link(APP, chip(80)), name(28));
    if (f === "medium") return VStack({ ...base }, Link(APP, HStack({ ...FULL, spacing: 20 }, chip(120),
      VStack({ ...FULL, align: "leading", spacing: 0, frameAlign: "leading" }, name(34), sub(17, { padding: { top: 4 } }), Spacer({ minLength: 8 }), open()))));
    if (f === "extraWide") return VStack({ ...base }, Link(APP, HStack({ ...FULL, spacing: 32 }, chip(310),
      VStack({ ...FULL, align: "leading", spacing: 8, frameAlign: "leading" }, name(48), sub(20), VStack({ maxWidth: "infinity", padding: { top: 16 } }, open())))));
    const xl = f === "extraLarge";
    return VStack({ ...base, spacing: 0 }, chip(xl ? 270 : 160), Spacer({ minLength: 6 }), name(34), sub(17, { padding: { top: 4 } }), Spacer({ minLength: 6 }),
      HStack({ spacing: 8, maxWidth: "infinity", }, TILES.map(tile)), xl ? Link(APP, HStack({ maxWidth: "infinity", padding: { top: 12 } }, open())) : null);
  },
  lockScreen: {
    circular: ctx => chip(56, "white"),
    rectangular: ctx => HStack({ spacing: 10, maxWidth: "infinity", frameAlign: "leading" }, chip(48, "white"), VStack({ align: "leading", spacing: 0 }, Text("La Cave", { font: 17, weight: "bold", lineLimit: 1 }), Text("Poker", { font: 15, color: "secondary", lineLimit: 1 }))),
    inline: ctx => Text("La Cave poker"),
  },
  extraWide: ctx => widget.render(ctx),
};
