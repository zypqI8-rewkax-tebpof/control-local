import Dexie from 'dexie';

export const db = new Dexie('ControlLocalDB');

db.version(1).stores({
  inventarios:
    '++id, titulo, lugar, fecha, responsable, estado, creadoEn, actualizadoEn',
  inventarioItems:
    '++id, inventarioId, codigo, descripcion, unidad, cantidadSistema, cantidadFisica, diferencia',
  comprobantes:
    '++id, inventarioId, tipo, numero, timbrado, fecha, proveedor, ruc, moneda, montoTotal, categoria, creadoEn, actualizadoEn',
  config: 'clave',
});

db.version(2).stores({
  inventarios:
    '++id, titulo, lugar, fecha, hora, tipo, solicitadoPor, responsable, estado, creadoEn, actualizadoEn',
  inventarioItems:
    '++id, inventarioId, codigo, descripcion, unidad, cantidadSistema, cantidadFisica, diferencia',
  comprobantes:
    '++id, inventarioId, tipo, numero, timbrado, fecha, proveedor, ruc, moneda, montoTotal, categoria, creadoEn, actualizadoEn',
  config: 'clave',
});

export const ESTADOS_INVENTARIO = [
  {
    value: 'pendiente',
    label: 'Pendiente',
    badgeClass: 'badge-estado-pendiente',
    dotColor: '#fbbf24',
  },
  {
    value: 'realizado',
    label: 'Realizado',
    badgeClass: 'badge-estado-realizado',
    dotColor: '#7cd458',
  },
  {
    value: 'cancelado',
    label: 'Cancelado',
    badgeClass: 'badge-estado-cancelado',
    dotColor: '#f28b8b',
  },
];

export const ESTADO_META = Object.fromEntries(
  ESTADOS_INVENTARIO.map((item) => [item.value, item])
);

export const TIPOS_INVENTARIO = [
  { value: 'programado', label: 'Programado' },
  { value: 'ciclico', label: 'Cíclico' },
  { value: 'sorpresivo', label: 'Sorpresivo' },
  { value: 'merma_destruccion', label: 'Merma / Destrucción' },
  { value: 'cierre', label: 'Cierre de período' },
  { value: 'otro', label: 'Otro' },
];

export const TIPO_INVENTARIO_META = Object.fromEntries(
  TIPOS_INVENTARIO.map((item) => [item.value, item])
);

export const CANALES_SOLICITUD = [
  { value: 'whatsapp', label: 'WhatsApp', icon: 'bi-whatsapp' },
  { value: 'correo', label: 'Correo', icon: 'bi-envelope' },
  { value: 'telefono', label: 'Llamada', icon: 'bi-telephone' },
  { value: 'presencial', label: 'Presencial', icon: 'bi-person-check' },
  { value: 'otro', label: 'Otro', icon: 'bi-chat-dots' },
];

export const CANAL_SOLICITUD_META = Object.fromEntries(
  CANALES_SOLICITUD.map((item) => [item.value, item])
);

export const TIPOS_COMPROBANTE = [
  { value: 'factura', label: 'Factura' },
  { value: 'boleta', label: 'Boleta' },
  { value: 'ticket', label: 'Ticket' },
  { value: 'recibo', label: 'Recibo' },
  { value: 'nota_credito', label: 'Nota de crédito' },
  { value: 'otro', label: 'Otro' },
];

export const CATEGORIAS_COMPROBANTE = [
  { value: 'mercaderia', label: 'Mercadería' },
  { value: 'insumos', label: 'Insumos' },
  { value: 'logistica', label: 'Logística / Flete' },
  { value: 'servicios', label: 'Servicios' },
  { value: 'viaticos', label: 'Viáticos' },
  { value: 'mantenimiento', label: 'Mantenimiento' },
  { value: 'otros', label: 'Otros' },
];

export const MONEDAS = [
  { value: 'PYG', label: 'Guaraníes (₲)', symbol: '₲', decimals: 0 },
  { value: 'USD', label: 'Dólares (US$)', symbol: 'US$', decimals: 2 },
  { value: 'ARS', label: 'Pesos (AR$)', symbol: 'AR$', decimals: 2 },
  { value: 'BRL', label: 'Reales (R$)', symbol: 'R$', decimals: 2 },
];

/**
 * Devuelve la fecha local actual en formato YYYY-MM-DD (sin desfase UTC).
 */
export function obtenerFechaHoyISO() {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, '0');
  const d = String(ahora.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Elimina un inventario y todos sus ítems de conteo en una sola transacción.
 */
export async function eliminarInventarioConItems(inventarioId) {
  await db.transaction('rw', db.inventarios, db.inventarioItems, async () => {
    await db.inventarioItems.where('inventarioId').equals(inventarioId).delete();
    await db.inventarios.delete(inventarioId);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () =>
      reject(reader.error || new Error('No se pudo leer el archivo adjunto.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(dataUrl, fallbackType = 'application/octet-stream') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) return null;

  const header = dataUrl.slice(0, commaIndex);
  const base64Data = dataUrl.slice(commaIndex + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : fallbackType;

  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function exportarRespaldoJSON() {
  const [inventariosRaw, inventarioItems, comprobantesRaw, config] =
    await Promise.all([
      db.inventarios.toArray(),
      db.inventarioItems.toArray(),
      db.comprobantes.toArray(),
      db.config.toArray(),
    ]);

  const inventarios = await Promise.all(
    inventariosRaw.map(async (inv) => {
      const { respaldoBlob, ...resto } = inv;
      if (respaldoBlob instanceof Blob) {
        const respaldoBase64 = await blobToBase64(respaldoBlob);
        return { ...resto, respaldoBase64 };
      }
      return { ...resto, respaldoBase64: null };
    })
  );

  const comprobantes = await Promise.all(
    comprobantesRaw.map(async (comp) => {
      const { adjuntoBlob, ...resto } = comp;
      if (adjuntoBlob instanceof Blob) {
        const adjuntoBase64 = await blobToBase64(adjuntoBlob);
        return { ...resto, adjuntoBase64 };
      }
      return { ...resto, adjuntoBase64: null };
    })
  );

  const exportadoEn = new Date().toISOString();
  await db.config.put({ clave: 'ultimoRespaldo', valor: exportadoEn });

  return {
    app: 'control-local',
    version: 2,
    exportadoEn,
    datos: {
      inventarios,
      inventarioItems,
      comprobantes,
      config,
    },
  };
}

export async function importarRespaldoJSON(payload) {
  if (
    !payload ||
    payload.app !== 'control-local' ||
    !payload.datos ||
    !Array.isArray(payload.datos.inventarios) ||
    !Array.isArray(payload.datos.inventarioItems) ||
    !Array.isArray(payload.datos.comprobantes)
  ) {
    throw new Error('El archivo no corresponde a un respaldo válido de Control Local.');
  }

  const inventariosListos = payload.datos.inventarios.map((inv) => {
    const { respaldoBase64, ...resto } = inv;
    const respaldoBlob = respaldoBase64
      ? base64ToBlob(respaldoBase64, inv.respaldoTipo || 'application/octet-stream')
      : null;
    return { ...resto, respaldoBlob };
  });

  const comprobantesListos = payload.datos.comprobantes.map((comp) => {
    const { adjuntoBase64, ...resto } = comp;
    const adjuntoBlob = adjuntoBase64
      ? base64ToBlob(adjuntoBase64, comp.adjuntoTipo || 'application/octet-stream')
      : null;
    return { ...resto, adjuntoBlob };
  });

  const configLista = Array.isArray(payload.datos.config) ? payload.datos.config : [];

  await db.transaction(
    'rw',
    db.inventarios,
    db.inventarioItems,
    db.comprobantes,
    db.config,
    async () => {
      await Promise.all([
        db.inventarios.clear(),
        db.inventarioItems.clear(),
        db.comprobantes.clear(),
        db.config.clear(),
      ]);

      if (inventariosListos.length > 0) {
        await db.inventarios.bulkPut(inventariosListos);
      }
      if (payload.datos.inventarioItems.length > 0) {
        await db.inventarioItems.bulkPut(payload.datos.inventarioItems);
      }
      if (comprobantesListos.length > 0) {
        await db.comprobantes.bulkPut(comprobantesListos);
      }
      if (configLista.length > 0) {
        await db.config.bulkPut(configLista);
      }
    }
  );
}

export async function limpiarBaseDeDatos() {
  await db.transaction(
    'rw',
    db.inventarios,
    db.inventarioItems,
    db.comprobantes,
    db.config,
    async () => {
      await Promise.all([
        db.inventarios.clear(),
        db.inventarioItems.clear(),
        db.comprobantes.clear(),
        db.config.clear(),
      ]);
    }
  );
}