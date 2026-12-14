const caminhos = {
  onda: "M3 10v4m4-8v12m5-16v20m5-14v8m4-6v4",
  pedidos: "M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6m-6 4h4",
  app: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2",
  recuperar: "M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l3 2",
  cancelar: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM6 6l12 12",
  sair: "M10 4H4v16h6m0-8h11m-4-4 4 4-4 4",
  lupa: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  filtros: "M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  data: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h2m3 0h1m3 0h1M7 17h2m3 0h1",
  baixo: "m6 9 6 6 6-6", direita: "m9 6 6 6-6 6", voltar: "M20 12H4m7 7-7-7 7-7",
  fechar: "m6 6 12 12M6 18 18 6", ok: "m4 12 5 5L20 6",
  erro: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5m0 4v.1",
  relogio: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  musica: "M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 9l11-2",
  pagina: "M3 4h18v16H3zM3 9h18M9 9v11",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  fotos: "M3 4h18v16H3zM3 17l5-5 4 4 5-6 4 5M10 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z",
  editar: "m4 15-1 6 6-1L21 8l-5-5L4 15Zm9-9 5 5M4 15l5 5",
  enviar: "m3 9 18-6-6 18-4-8-8-4ZM11 13 21 3",
  link: "M10 14l4-4m-5 1-2 1a5 5 0 1 0 6 7l2-2m0-4 2-1a5 5 0 1 0-6-7L9 7",
  rastreio: "M3 8V4h4m10 0h4v4m0 8v4h-4M3 16v4h4M3 12h18",
  livro: "M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1Zm0 0v14",
  compras: "M4 7h16l1 14H3zM9 9V6a3 3 0 0 1 6 0v3",
} as const;

export type NomeIcone = keyof typeof caminhos;
export default function Icone({ nome, tamanho = 19 }: { nome: NomeIcone; tamanho?: number }) {
  return <svg aria-hidden="true" width={tamanho} height={tamanho} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={caminhos[nome]} />
  </svg>;
}
