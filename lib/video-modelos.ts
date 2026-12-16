/** Somente o desenho é editável. O motor, a versão da faixa e o direito a fotos vêm do pedido. */
export const MODELOS_VIDEO = {
  cine: "Cine", album: "Álbum", vinilo: "Vinilo", jardin: "Jardín", estelar: "Estelar",
} as const;
export type ModeloVideo = keyof typeof MODELOS_VIDEO;

export function ehModeloVideo(valor: unknown): valor is ModeloVideo {
  return typeof valor === "string" && Object.prototype.hasOwnProperty.call(MODELOS_VIDEO, valor);
}

export function modeloDoVideo(opcoes: unknown): ModeloVideo | null {
  if (!opcoes || typeof opcoes !== "object" || !("video_template" in opcoes)) return null;
  return ehModeloVideo(opcoes.video_template) ? opcoes.video_template : null;
}

export function opcoesVideoEs(lookalike: boolean, versao: 1 | 2, modelo: ModeloVideo | null) {
  return {
    modelo: "cartoon", lookalike,
    ...(versao === 2 ? { versao } : {}),
    ...(modelo ? { video_template: modelo } : {}),
  };
}
