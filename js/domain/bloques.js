// Bloques de Inicio que el usuario puede ordenar u ocultar. Se guarda en
// ajustes/inicio = { orden: [ids], ocultos: [ids] }. "Tu dinero en total" es fijo.

export const BLOQUES = [
    { id: 'cuentas', nombre: 'Cuentas' },
    { id: 'viene', nombre: 'Lo que viene' },
    { id: 'mes', nombre: 'Este mes' },
    { id: 'finmes', nombre: 'Fin de mes' },
    { id: 'categorias', nombre: 'Gastos por categoría' },
];

// Lista completa en el orden del usuario. Ignora ids desconocidos o repetidos, y los
// bloques nuevos (que no estaban cuando guardó) quedan al final.
export function bloquesInicio(guardado) {
    const lista = (x) => (Array.isArray(x) ? x : Object.values(x || {}));
    const ocultos = new Set(lista(guardado?.ocultos));
    const ids = [...new Set([...lista(guardado?.orden), ...BLOQUES.map(b => b.id)])];
    return ids.map(id => BLOQUES.find(b => b.id === id)).filter(Boolean).map(b => ({ ...b, oculto: ocultos.has(b.id) }));
}

const aGuardar = (bloques) => ({ orden: bloques.map(b => b.id), ocultos: bloques.filter(b => b.oculto).map(b => b.id) });

// Sube (-1) o baja (1) un bloque. → lo que se guarda en ajustes.
export function moverBloque(guardado, id, paso) {
    const b = bloquesInicio(guardado), i = b.findIndex(x => x.id === id), j = i + paso;
    if (i >= 0 && j >= 0 && j < b.length) [b[i], b[j]] = [b[j], b[i]];
    return aGuardar(b);
}

export function alternarBloque(guardado, id) {
    return aGuardar(bloquesInicio(guardado).map(b => (b.id === id ? { ...b, oculto: !b.oculto } : b)));
}
