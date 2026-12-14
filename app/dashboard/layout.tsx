import "./painel.css";
import ConsultaPedido from "@/components/painel/ConsultaPedido";

export default function LayoutPainel({ children }: { children: React.ReactNode }) {
  return <div className="painel"><ConsultaPedido>{children}</ConsultaPedido></div>;
}
