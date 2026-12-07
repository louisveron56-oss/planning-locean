// Prism — audit du visuel : couleurs écrites en dur et styles posés directement, fichier par fichier.
// Lecture seule. Usage : node scripts/audit-styles.mjs   (ajouter --md pour un tableau Markdown)
// Les jetons du thème (prism-refonte.css) sont exclus : c'est le seul endroit où une couleur est permise.
import { readdirSync, readFileSync } from "node:fs";
const ALLOWED = new Set(["prism-refonte.css", "prism-ui.css"]);
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g;
const INLINE = /style\s*=\s*["'`]|\.style\.(?!setProperty\(['"]--)[a-zA-Z]+\s*=|\.style\.cssText\s*=/g;
const rows = readdirSync(".")
  .filter(f => /\.(js|css|html)$/.test(f) && !ALLOWED.has(f))
  .map(f => { const t = readFileSync(f, "utf8"); return { f, couleurs: (t.match(COLOR) || []).length, styles: (t.match(INLINE) || []).length, lignes: t.split("\n").length }; })
  .filter(r => r.couleurs || r.styles)
  .sort((a, b) => b.couleurs + b.styles - (a.couleurs + a.styles));
if (process.argv.includes("--md")) {
  console.log("| Fichier | Couleurs en dur | Styles posés | Lignes |\n|---|---:|---:|---:|");
  rows.forEach(r => console.log(`| \`${r.f}\` | ${r.couleurs} | ${r.styles} | ${r.lignes} |`));
} else rows.forEach(r => console.log(String(r.couleurs).padStart(4), String(r.styles).padStart(4), r.f));
console.log((process.argv.includes("--md") ? "\n" : "") + `Total : ${rows.reduce((t, r) => t + r.couleurs, 0)} couleurs en dur, ${rows.reduce((t, r) => t + r.styles, 0)} styles posés, ${rows.length} fichiers à migrer.`);
