import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';

export function ProductsPage() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<{ id: string; name: string } | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    sku: '',
    category: 'Service',
    unit: 'Unit',
    default_price: 0,
    tax_rate: 18,
  });

  const { data } = useQuery({
    queryKey: ['products'],
    queryFn: () => api<{ products: any[] }>('/products'),
  });

  const createMut = useMutation({
    mutationFn: (payload: any) => api('/products', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setShowModal(false);
      setForm({ name: '', description: '', sku: '', category: 'Service', unit: 'Unit', default_price: 0, tax_rate: 18 });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api(`/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmDeleteProduct(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate({ ...form, default_price: Number(form.default_price), tax_rate: Number(form.tax_rate) });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Product & Service Catalogue</h1>
          <p className="text-sm text-slate-500">Reusable items with default pricing and GST tax rates</p>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="h-4 w-4" /> Add Item
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(data?.products || []).length === 0 ? (
          <div className="sm:col-span-3 card p-10 text-center text-sm text-slate-500">No catalogue items yet.</div>
        ) : (
          data!.products.map((p) => (
            <div key={p.id} className="card p-5 space-y-2">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-blue-700" />
                  <h3 className="font-bold text-base text-slate-900">{p.name}</h3>
                </div>
                <button type="button" onClick={() => setConfirmDeleteProduct({ id: p.id, name: p.name })} className="text-slate-400 hover:text-red-600 cursor-pointer">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {p.description && <p className="text-xs text-slate-500">{p.description}</p>}
              <div className="pt-2 flex items-center justify-between text-xs font-semibold">
                <span className="text-blue-800">₹{Number(p.default_price).toLocaleString()} / {p.unit}</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">GST {p.tax_rate}%</span>
              </div>
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[90] bg-slate-900/60 flex items-start sm:items-center justify-center ios-modal-overlay">
          <div className="w-full max-w-md bg-white rounded-2xl my-auto p-4 sm:p-6 ios-modal-card space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 className="font-bold text-lg">Add Product / Service</h2>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" placeholder="Product/Service Name *" />
              <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field" placeholder="Description" />
              <div className="grid grid-cols-2 gap-3">
                <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="input-field" placeholder="SKU / Code" />
                <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="input-field" placeholder="Unit (e.g. Project, Hr)" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Default Price (₹)</label>
                  <input type="number" min={0} value={form.default_price} onChange={(e) => setForm({ ...form, default_price: Number(e.target.value) })} className="input-field" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">GST Rate (%)</label>
                  <input type="number" min={0} max={28} value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className="input-field" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
                <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">Save Item</button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        open={Boolean(confirmDeleteProduct)}
        title="Delete Product / Service"
        itemName={confirmDeleteProduct?.name}
        loading={deleteMut.isPending}
        onCancel={() => setConfirmDeleteProduct(null)}
        onConfirm={() => confirmDeleteProduct && deleteMut.mutate(confirmDeleteProduct.id)}
      />
    </div>
  );
}
