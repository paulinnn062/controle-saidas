// Escolha da lente traseira da câmera do app (regra pura, testada em tests/lentes.test.js).

/**
 * Câmeras traseiras, com a principal primeiro. No Android os nomes são como
 * "camera2 0, facing back"; a de menor número é a principal (as outras são
 * grande-angular, tele...). Os nomes só aparecem depois que a câmera foi liberada.
 */
export function ordenarLentesTraseiras(dispositivos) {
  const cameras = dispositivos.filter((d) => d.kind === 'videoinput');
  const traseiras = cameras.filter((d) => /back|rear|traseira|environment/i.test(d.label));
  const numero = (d) => {
    const m = /camera2?\s*(\d+)/i.exec(d.label);
    return m ? Number(m[1]) : Infinity;
  };
  return traseiras
    .map((d, i) => ({ d, i }))
    .sort((a, b) => numero(a.d) - numero(b.d) || a.i - b.i)
    .map(({ d }) => d);
}
