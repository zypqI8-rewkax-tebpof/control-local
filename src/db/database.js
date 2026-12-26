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

db.version(3).stores({
  inventarios:
    '++id, titulo, lugar, fecha, hora, tipo, solicitadoPor, responsable, estado, creadoEn, actualizadoEn',
  inventarioItems:
    '++id, inventarioId, codigo, descripcion, unidad, cantidadSistema, cantidadFisica, diferencia',
  comprobantes:
    '++id, inventarioId, tipo, numero, timbrado, fecha, proveedor, ruc, moneda, montoTotal, categoria, creadoEn, actualizadoEn',
  arqueos:
    '++id, fecha, hora, caja, responsable, turno, estado, moneda, diferencia, creadoEn, actualizadoEn',
  config: 'clave',
});

export const BACKUP_APP_ID = 'control-local';
export const BACKUP_FORMAT_VERSION = 3;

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

export const ESTADOS_ARQUEO = [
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

export const ESTADO_ARQUEO_META = Object.fromEntries(
  ESTADOS_ARQUEO.map((item) => [item.value, item])
);

export const TURNOS_ARQUEO = [
  { value: 'Mañana', label: 'Mañana' },
  { value: 'Tarde', label: 'Tarde' },
  { value: 'Cierre', label: 'Cierre' },
  { value: 'Sorpresa', label: 'Sorpresa' },
];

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
 * Elimina un inventario, todos sus ítems y desvincula comprobantes asociados
 * en una sola transacción.
 */
export async function eliminarInventarioConItems(inventarioId) {
  const id =
    typeof inventarioId === 'string' && /^\d+$/.test(inventarioId)
      ? Number(inventarioId)
      : inventarioId;

  await db.transaction(
    'rw',
    [db.inventarios, db.inventarioItems, db.comprobantes],
    async () => {
      await db.inventarioItems.where('inventarioId').equals(id).delete();
      await db.comprobantes
        .where('inventarioId')
        .equals(id)
        .modify({ inventarioId: null });
      await db.inventarios.delete(id);
    }
  );
}

/**
 * Convierte un Blob a Data URL (Base64).
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () =>
      reject(reader.error || new Error('No se pudo leer el archivo adjunto.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Convierte un Data URL (Base64) a Blob de forma segura.
 * Devuelve null si el formato es inválido o está corrupto.
 */
export function dataUrlToBlob(dataUrl, fallbackType = 'application/octet-stream') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex === -1) return null;

  const header = dataUrl.slice(0, commaIndex);
  const base64Data = dataUrl.slice(commaIndex + 1).replace(/\s+/g, '');
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : fallbackType;

  try {
    const binary = atob(base64Data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

export async function exportarRespaldoJSON() {
  const [inventariosRaw, inventarioItems, comprobantesRaw, arqueos, configRaw] =
    await Promise.all([
      db.inventarios.toArray(),
      db.inventarioItems.toArray(),
      db.comprobantes.toArray(),
      db.arqueos.toArray(),
      db.config.toArray(),
    ]);

  let adjuntosIncluidos = 0;

  const inventarios = await Promise.all(
    inventariosRaw.map(async (inv) => {
      const { respaldoBlob, ...resto } = inv;
      if (respaldoBlob instanceof Blob) {
        const respaldoBase64 = await blobToDataUrl(respaldoBlob);
        adjuntosIncluidos += 1;
        return {
          ...resto,
          respaldoNombre: resto.respaldoNombre || 'respaldo',
          respaldoTipo: resto.respaldoTipo || respaldoBlob.type || 'application/octet-stream',
          respaldoTamano: resto.respaldoTamano || respaldoBlob.size || 0,
          respaldoBase64,
        };
      }
      return {
        ...resto,
        respaldoNombre: '',
        respaldoTipo: '',
        respaldoTamano: 0,
        respaldoBase64: null,
      };
    })
  );

  const comprobantes = await Promise.all(
    comprobantesRaw.map(async (comp) => {
      const { adjuntoBlob, ...resto } = comp;
      if (adjuntoBlob instanceof Blob) {
        const adjuntoBase64 = await blobToDataUrl(adjuntoBlob);
        adjuntosIncluidos += 1;
        return {
          ...resto,
          adjuntoNombre: resto.adjuntoNombre || 'comprobante',
          adjuntoTipo: resto.adjuntoTipo || adjuntoBlob.type || 'application/octet-stream',
          adjuntoTamano: resto.adjuntoTamano || adjuntoBlob.size || 0,
          adjuntoBase64,
        };
      }
      return {
        ...resto,
        adjuntoNombre: '',
        adjuntoTipo: '',
        adjuntoTamano: 0,
        adjuntoBase64: null,
      };
    })
  );

  const exportadoEn = new Date().toISOString();
  const registroUltimo = { clave: 'ultimoRespaldo', valor: exportadoEn };
  await db.config.put(registroUltimo);

  const config = [
    ...configRaw.filter((entry) => entry?.clave !== 'ultimoRespaldo'),
    registroUltimo,
  ];

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_FORMAT_VERSION,
    exportadoEn,
    incluyeAdjuntos: true,
    resumen: {
      inventarios: inventarios.length,
      inventarioItems: inventarioItems.length,
      comprobantes: comprobantes.length,
      arqueos: arqueos.length,
      config: config.length,
      adjuntosIncluidos,
    },
    data: {
      inventarios,
      inventarioItems,
      comprobantes,
      arqueos,
      config,
    },
  };
}

export async function importarRespaldoJSON(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('El archivo no corresponde a un respaldo válido de Control Local.');
  }

  if (payload.app && payload.app !== BACKUP_APP_ID) {
    throw new Error('El archivo no corresponde a un respaldo válido de Control Local.');
  }

  const source = payload.data || payload.datos;
  if (
    !source ||
    !Array.isArray(source.inventarios) ||
    !Array.isArray(source.inventarioItems) ||
    !Array.isArray(source.comprobantes)
  ) {
    throw new Error('El archivo no corresponde a un respaldo válido de Control Local.');
  }

  // Decodificamos Base64 -> Blob ANTES de abrir la transacción IndexedDB
  const inventariosListos = source.inventarios.map((inv) => {
    const { respaldoBase64, respaldoBlob: _omit, ...resto } = inv;
    const respaldoBlob = respaldoBase64
      ? dataUrlToBlob(respaldoBase64, inv.respaldoTipo || 'application/octet-stream')
      : null;
    return {
      ...resto,
      respaldoBlob,
      respaldoNombre: respaldoBlob ? resto.respaldoNombre || 'respaldo' : '',
      respaldoTipo: respaldoBlob ? resto.respaldoTipo || respaldoBlob.type : '',
      respaldoTamano: respaldoBlob ? resto.respaldoTamano || respaldoBlob.size : 0,
    };
  });

  const comprobantesListos = source.comprobantes.map((comp) => {
    const { adjuntoBase64, adjuntoBlob: _omit, ...resto } = comp;
    const adjuntoBlob = adjuntoBase64
      ? dataUrlToBlob(adjuntoBase64, comp.adjuntoTipo || 'application/octet-stream')
      : null;
    return {
      ...resto,
      adjuntoBlob,
      adjuntoNombre: adjuntoBlob ? resto.adjuntoNombre || 'comprobante' : '',
      adjuntoTipo: adjuntoBlob ? resto.adjuntoTipo || adjuntoBlob.type : '',
      adjuntoTamano: adjuntoBlob ? resto.adjuntoTamano || adjuntoBlob.size : 0,
    };
  });

  const arqueosListos = Array.isArray(source.arqueos) ? source.arqueos : [];
  const configLista = Array.isArray(source.config)
    ? source.config.filter((entry) => entry && typeof entry.clave === 'string')
    : [];

  await db.transaction(
    'rw',
    [db.inventarios, db.inventarioItems, db.comprobantes, db.arqueos, db.config],
    async () => {
      await Promise.all([
        db.inventarios.clear(),
        db.inventarioItems.clear(),
        db.comprobantes.clear(),
        db.arqueos.clear(),
      ]);

      if (configLista.length > 0) {
        await db.config.clear();
      }

      if (inventariosListos.length > 0) {
        await db.inventarios.bulkPut(inventariosListos);
      }
      if (source.inventarioItems.length > 0) {
        await db.inventarioItems.bulkPut(source.inventarioItems);
      }
      if (comprobantesListos.length > 0) {
        await db.comprobantes.bulkPut(comprobantesListos);
      }
      if (arqueosListos.length > 0) {
        await db.arqueos.bulkPut(arqueosListos);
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
    [db.inventarios, db.inventarioItems, db.comprobantes, db.arqueos, db.config],
    async () => {
      await Promise.all([
        db.inventarios.clear(),
        db.inventarioItems.clear(),
        db.comprobantes.clear(),
        db.arqueos.clear(),
        db.config.clear(),
      ]);
    }
  );
}