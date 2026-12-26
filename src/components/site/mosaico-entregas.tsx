import { FOTOS_ENTREGAS } from "@/lib/empresa";

const COLUNAS = 5;
const POR_COLUNA = 4;

/**
 * Mosaico de fotos de entregas de chaves que passa devagar atrás do destaque.
 * As colunas sobem e descem alternadas; cada coluna repete as fotos para o movimento não "pular".
 * No celular aparecem só 2 colunas.
 */
export function MosaicoEntregas() {
  const colunas = Array.from({ length: COLUNAS }, (_, c) =>
    Array.from({ length: POR_COLUNA }, (_, k) => FOTOS_ENTREGAS[(c * POR_COLUNA + k) % FOTOS_ENTREGAS.length])
  );

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 flex gap-2.5 p-2.5 opacity-60">
        {colunas.map((fotos, c) => (
          <div key={c} className={c >= 2 ? "hidden min-w-0 flex-1 sm:block" : "min-w-0 flex-1"}>
            <div className={c % 2 === 0 ? "mosaico-sobe" : "mosaico-desce"} style={{ animationDuration: `${70 + c * 9}s` }}>
              {[...fotos, ...fotos].map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={src}
                  alt=""
                  loading={i < 2 ? "eager" : "lazy"}
                  decoding="async"
                  className="mb-2.5 aspect-[3/4] w-full rounded-2xl object-cover"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* véu verde para o texto ficar legível */}
      <div className="absolute inset-0 bg-gradient-to-b from-brand-700/80 to-brand-700/95 sm:bg-gradient-to-r sm:from-brand-700/[0.97] sm:via-brand-700/90 sm:to-brand-700/55" />
    </div>
  );
}
