import { useEffect, useRef } from 'react';
import { formatearBytes } from '../../utils/formatters';

function BlobPreview({ blob, tipo = '', nombre = '', tamano = 0, className = '' }) {
  const imgRef = useRef(null);
  const esImagen =
    (tipo && tipo.startsWith('image/')) ||
    (blob instanceof Blob && blob.type.startsWith('image/'));

  useEffect(() => {
    const el = imgRef.current;
    if (!esImagen || !(blob instanceof Blob) || !el) return undefined;

    const objectUrl = URL.createObjectURL(blob);
    el.src = objectUrl;

    return () => {
      el.removeAttribute('src');
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob, esImagen]);

  if (!(blob instanceof Blob)) return null;

  if (esImagen) {
    return (
      <div className={`cl-blob-img-wrap ${className}`}>
        <img
          ref={imgRef}
          alt={nombre || 'Archivo de respaldo'}
          className="cl-blob-img"
        />
      </div>
    );
  }

  return (
    <div className={`cl-blob-file-card ${className}`}>
      <div className="cl-blob-file-icon" aria-hidden="true">
        <i className="bi bi-file-earmark-pdf-fill" />
      </div>
      <div className="min-w-0 flex-grow-1">
        <div className="small fw-semibold text-truncate">
          {nombre || 'Documento PDF adjunto'}
        </div>
        <div className="cl-micro-text">{formatearBytes(tamano || blob.size)}</div>
      </div>
    </div>
  );
}

export default BlobPreview;