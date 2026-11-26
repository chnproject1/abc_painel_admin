/**
 * Corrige e-mails digitados errado (gmial.com, hotmai.com, gmail.con, gmil.comp…)
 * antes do primeiro envio. Só mexe no que é certeza: antes do @ só tira acento, e só
 * corrige os provedores grandes (Gmail, Hotmail, Yahoo, Outlook, iCloud) — domínio que
 * não é deles passa como está. Terminações reais (.com.mx, .es, .cl…) também passam.
 *
 * Em dois passos, para pegar erros juntos (gmil.comp → gmail.com):
 *   1. o nome do provedor: gmil / gimail / gemail → gmail; hormail → hotmail…
 *   2. o final: .comp / .comi / .coma / .cpm / .con / .co / .cm… → .com
 */
const PROVEDORES: Record<string, string[]> = {
  gmail: ["gmial", "gmai", "gamil", "gmal", "gnail", "gmaill", "gmil", "gmali", "gmeil", "gimail", "gemail", "gmaail", "gmsil", "gmqil", "gmaik", "gmajl", "gmail"],
  hotmail: ["hotmai", "hotmial", "hotmal", "hotmil", "hotamil", "hotmaill", "homail", "hotmaul", "hotmsil", "hormail", "jotmail", "hotnail", "hotmail"],
  yahoo: ["yaho", "yahooo", "yhoo", "yhaoo", "yaoo", "yahho", "tahoo", "yahoo"],
  outlook: ["outlok", "outllok", "outloo", "outlool", "outlook"],
  icloud: ["iclod", "icoud", "iclud", "icloud"],
};
const PROVEDOR: Record<string, string> = Object.fromEntries(
  Object.entries(PROVEDORES).flatMap(([certo, variantes]) => variantes.map((v) => [v, certo])),
);
// terminações que existem de verdade nesses provedores (gmail.com.mx não existe, mas hotmail.com.mx sim)
const FINAL_REAL = /^(com\.(mx|ar|co|pe|br|ve|uy|py|ec|bo|gt|sv|hn|ni|cr|pa|do|pr)|es|cl|fr|it|de|co\.uk|net)$/;
// lixo no lugar de ".com": comp, comi, coma, comm, con, co, cm, om, cpm, xom, vom…
const FINAL_COM = /^(c[o0]?[a-z]{0,3}|om|xom|vom|cpm)$/;

export function corrigirEmail(bruto: unknown): string {
  // sem acento: Gmail, Hotmail etc. não aceitam (garcía → garcia)
  // "?..." depois do domínio é lixo de link (corta); "?" antes do @ é só um caractere a mais (tira)
  const limpo = String(bruto ?? "").trim().toLowerCase().replace(/\s+/g, "");
  const arroba = limpo.lastIndexOf("@");
  const email = (arroba < 0 ? limpo : limpo.slice(0, arroba).replace(/\?/g, "") + "@" + limpo.slice(arroba + 1).split("?")[0])
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  const m = email.slice(at + 1).match(/^([a-z0-9]+)\.(.+)$/);
  const provedor = m && PROVEDOR[m[1]];
  // outros domínios: só o ".con" / ".comm" no fim, que é certeza (empresa.con → empresa.com)
  if (!m || !provedor) return email.replace(/\.(con|comm|vom|xom)$/, ".com");
  let final = m[2];
  if (provedor === "gmail" && final !== "com") final = "com";   // gmail só existe .com
  else if (/^cl+$/.test(final)) final = "cl";   // hotmail.cll → hotmail.cl (Chile)
  else if (!FINAL_REAL.test(final) && FINAL_COM.test(final)) final = "com";
  return `${email.slice(0, at)}@${provedor}.${final}`;
}
