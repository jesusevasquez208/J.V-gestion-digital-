import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_COLORS, type Category, type Product } from '../types';
import { Modal } from './Modal';

interface CategoriesViewProps {
  categories: Category[];
  products: Product[];
  onSaveCategory: (data: { id?: string; name: string; color: string }) => Promise<void>;
  onDeleteCategory: (category: Category) => Promise<void>;
}

export function CategoriesView({
  categories,
  products,
  onSaveCategory,
  onDeleteCategory,
}: CategoriesViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(CATEGORY_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const openNew = () => {
    setEditing(null);
    setName('');
    setColor(CATEGORY_COLORS[0]);
    setFormOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setColor(cat.color);
    setFormOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSaveCategory({
        id: editing?.id,
        name: name.trim(),
        color,
      });
      setFormOpen(false);
    } catch {
      // El error ya fue notificado con toast en App.tsx; mantenemos el modal abierto.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="text-xs text-[var(--text-muted)]">
          {categories.length} {categories.length === 1 ? 'categoría' : 'categorías'} registradas
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Nueva categoría
        </button>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-12 text-center text-sm text-[var(--text-secondary)]">
          No hay categorías en esta cuenta. Crea una nueva para organizar tu inventario.
        </div>
      ) : (
        <div className="grid grid-cols-3 xl:grid-cols-4 gap-4">
          {categories.map((cat) => {
            const count = products.filter((p) => p.categoryId === cat.id).length;
            return (
              <div
                key={cat.id}
                className="flex items-center gap-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3.5"
              >
                <span
                  className="h-3.5 w-3.5 rounded shrink-0"
                  style={{ backgroundColor: cat.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {cat.name}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {count} {count === 1 ? 'producto' : 'productos'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Editar ${cat.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-emerald)] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(cat)}
                    aria-label={`Eliminar ${cat.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar categoría' : 'Nueva categoría'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Nombre
            </label>
            <input
              id="cat-name"
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Charcutería"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">Color identificador</span>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLORS.map((hex) => {
                const selected = hex.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    aria-label={`Color ${hex}`}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-transform cursor-pointer ${
                      selected ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface-card)] scale-105' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {selected && <Check className="h-4 w-4 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
            >
              {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear categoría'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar categoría"
        maxWidthClass="max-w-sm"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              ¿Eliminar <strong className="text-[var(--text-primary)]">{deleteTarget.name}</strong>? Si tiene productos asociados, se moverán automáticamente a <strong>Otros</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  await onDeleteCategory(target);
                }}
                className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
