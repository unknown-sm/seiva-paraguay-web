const API_BASE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:3001/api'
  : '/api';

export interface PriceTier {
  min_cantidad: number;
  max_cantidad: number | null;
  descuento: number;
}

export interface MarcaDescuento {
  marca_id: number;
  marca_nombre: string;
  min_cantidad: number;
  max_cantidad: number | null;
  tipo_descuento: string;
  valor: number;
  exclusiones: number[];
  inclusiones: number[];
  etiqueta: string;
}

export interface Variante {
  nombre: string
  precio?: number
  stock?: number
}

export interface Product {
  id: number;
  nombre: string;
  slug?: string;
  precio: number;
  precio_anterior: number | null;
  categoria: string;
  subcategoria: string;
  descripcion: string;
  descripcion_larga?: string;
  imagen: string;
  galeria?: string[];
  etiquetas: string[];
  destacado: boolean;
  activo: boolean;
  stock: number;
  sku?: string;
  marca?: string;
  seo_descripcion?: string;
  crosssell?: number[];
  upsell?: number[];
  categoria_id?: number;
  price_tiers?: PriceTier[];
  marca_descuento?: MarcaDescuento;
  featured_order?: number;
  delivery_gratis?: boolean;
  variantes?: Variante[];
  // Solo en ítems de carrito generados desde una variante (repuesto/accesorio)
  variante_de?: number;
  variante_idx?: number;
}

const IMAGE_BASE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:3001'
  : '';

export function fixImageUrl(imagen: string): string {
  if (!imagen) return '';
  if (imagen.startsWith('http')) return imagen;
  // Already has full path (from upload endpoint)
  if (imagen.startsWith('/img/productos/')) return imagen;
  const base = IMAGE_BASE || '/img/productos';
  return base + '/' + imagen.replace(/^\//, '');
}

const RESPONSIVE_SIZES = [150, 300, 600, 1000, 1600];

// Build responsive srcset/sizes from a product image URL.
// Backend generates WebP variants named `<base>-<size>w.webp`.
// `src` keeps the original (JPEG/PNG) as fallback for browsers without WebP.
export function imageSrcSet(imagen: string): { src: string; srcset: string; sizes: string } {
  const src = fixImageUrl(imagen);
  if (!src) return { src: '', srcset: '', sizes: '' };
  const base = src.replace(/\.[^.]+$/, '');
  const srcset = RESPONSIVE_SIZES
    .map(s => `${base}-${s}w.webp ${s}w`)
    .join(', ');
  const sizes = '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 320px';
  return { src, srcset, sizes };
}

export async function fetchProducts(): Promise<Product[]> {
  const res = await fetch(`${API_BASE}/productos`);
  if (!res.ok) throw new Error('Failed to fetch products');
  const products: Product[] = await res.json();
  return products.map(p => ({ ...p, imagen: fixImageUrl(p.imagen) }));
}

export async function fetchFeatured(): Promise<Product[]> {
  const res = await fetch(`${API_BASE}/productos/destacados`);
  if (!res.ok) throw new Error('Failed to fetch featured products');
  const products: Product[] = await res.json();
  return products.map(p => ({ ...p, imagen: fixImageUrl(p.imagen) }));
}

export async function fetchHeroProduct(): Promise<Product | null> {
  const res = await fetch(`${API_BASE}/hero-producto`);
  if (!res.ok) return null;
  const product: Product = await res.json();
  if (!product) return null;
  return { ...product, imagen: fixImageUrl(product.imagen) };
}

export function formatPrice(price: number): string {
  return 'Gs.' + price.toLocaleString('es-PY');
}

export function generateWhatsAppLink(product: Product): string {
  const baseUrl = window.location.origin;
  const productUrl = `${baseUrl}/producto/${product.slug || product.id}`;
  const msg = encodeURIComponent(
    `Hola Seiva! Me interesa:\n\n*${product.nombre}*\nPrecio: ${formatPrice(product.precio)}\n\n${productUrl}`
  );
  return `https://wa.me/595992120303?text=${msg}`;
}

export interface PedidoPayload {
  cliente: string;
  whatsapp: string;
  direccion: string;
  productos: { id: number; nombre: string; precio: number; cantidad: number }[];
  total: number;
  metodo_pago: string;
  notas?: string;
}

export async function createPedido(payload: PedidoPayload): Promise<{ id: number; estado: string }> {
  const res = await fetch(`${API_BASE}/pedidos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create pedido');
  return res.json();
}

export function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent || ''
}

export function getProductBadges(product: Product): { label: string; color: string }[] {
  const badgeMap: Record<string, { label: string; color: string }> = {
    nuevo: { label: 'Nuevo', color: '#3B82F6' },
    popular: { label: 'Popular', color: '#F59E0B' },
    oferta: { label: 'Oferta', color: '#2D6A4F' },
    combo: { label: 'Combo', color: '#2D6A4F' },
    envio_gratis: { label: 'Envío gratis', color: '#10B981' },
    mas_vendido: { label: 'Más vendido', color: '#8B5CF6' },
    '2x1': { label: '2x1', color: '#EC4899' },
    '3x2': { label: '3x2', color: '#F97316' },
    '2x150': { label: '2x150', color: '#EC4899' },
  }
  const badges = (product.etiquetas || [])
    .map(t => badgeMap[t] || (t ? { label: t, color: '#2D6A4F' } : null))
    .filter((b): b is { label: string; color: string } => Boolean(b))
  if (product.delivery_gratis) {
    badges.push({ label: 'Delivery gratis', color: '#10B981' })
  }
  return badges
}

export function getDiscountedPrice(product: Product, quantity: number): number {
  const tier = getBestActiveTier(product, quantity)
  return tier ? product.precio - tier.descuento : product.precio
}

export function getActiveTier(product: Product, quantity: number): PriceTier | undefined {
  return getBestActiveTier(product, quantity)
}

function getBestActiveTier(product: Product, quantity: number): PriceTier | undefined {
  if (!product.price_tiers?.length) return undefined
  let best: PriceTier | undefined
  for (const t of product.price_tiers) {
    if (quantity >= t.min_cantidad && (t.max_cantidad === null || quantity <= t.max_cantidad)) {
      if (!best || t.descuento > best.descuento) best = t
    }
  }
  return best
}

export function getNextTier(product: Product, quantity: number): PriceTier | undefined {
  if (!product.price_tiers?.length) return undefined
  return product.price_tiers.find(t =>
    quantity < t.min_cantidad
  )
}

export function getBestTier(product: Product): PriceTier | undefined {
  if (!product.price_tiers?.length) return undefined
  let best = product.price_tiers[0]
  for (const t of product.price_tiers) {
    if (t.descuento > best.descuento) best = t
  }
  return best
}

export function getTierLabel(tier: PriceTier, product: Product): string {
  const price = product.precio - tier.descuento
  const range = tier.max_cantidad ? `${tier.min_cantidad}-${tier.max_cantidad}u` : `${tier.min_cantidad}+u`
  return `${range} ${formatPrice(price)}`
}

// Convierte una variante (ej. repuesto) en un ítem de carrito independiente.
// El id es negativo y único por (producto, variante) para no chocar con el
// producto base ni con otros productos del carrito; el pedido envía
// variante_de/variante_idx para que el backend descuente el stock correcto.
export function variantToCartProduct(product: Product, idx: number): Product {
  const v = product.variantes?.[idx]
  if (!v) return product
  return {
    ...product,
    id: -(product.id * 100 + idx + 1),
    nombre: `${product.nombre} - ${v.nombre}`,
    precio: v.precio && v.precio > 0 ? v.precio : product.precio,
    precio_anterior: null,
    stock: v.stock === undefined ? product.stock : v.stock,
    price_tiers: undefined,
    marca_descuento: undefined,
    variantes: undefined,
    variante_de: product.id,
    variante_idx: idx,
  }
}

export function getBestDisplayPrice(product: Product): number {
  if (!product.variantes?.length) return product.precio
  // Buscar variante con stock disponible y precio más bajo
  let best = product.precio
  for (const v of product.variantes) {
    const stockOk = v.stock === undefined || v.stock > 0
    if (v.precio && v.precio < best && stockOk) {
      best = v.precio
    }
  }
  return best
}

export interface Promo {
  id: number
  tipo: string
  nombre: string
  producto_id: number | null
  marca_id: number | null
  compra_min_cantidad: number
  compra_min_monto: number
  regala_cantidad: number
  regala_producto_id: number | null
  descuento_valor: number
  descuento_tipo: string
  cupon_codigo: string | null
  cupon_usos_max: number | null
  cupon_usos_actuales: number
  fecha_inicio: string | null
  fecha_fin: string | null
  activo: number
  prioridad: number
}

export async function fetchPromos(): Promise<Promo[]> {
  const res = await fetch(`${API_BASE}/promos`)
  if (!res.ok) throw new Error('Failed to fetch promos')
  return res.json()
}

export async function validateCupon(codigo: string): Promise<{ id: number; descuento_valor: number; descuento_tipo: string; minimo_compra: number } | null> {
  try {
    const res = await fetch(`${API_BASE}/cupones/validar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo })
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}
