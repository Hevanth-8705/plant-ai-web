import React, { useState, useEffect } from 'react';
import { Star, Plus, Trash2, Sprout } from 'lucide-react';
import { api } from '../services/api.ts';
import { WishlistItem } from '../types/index.ts';
import { Button } from '../components/common/Button.tsx';
import { Card } from '../components/common/Card.tsx';
import { Modal } from '../components/common/Modal.tsx';

export const WishlistPage: React.FC = () => {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [species, setSpecies] = useState('');
  const [category, setCategory] = useState<any>('houseplant');
  const [notes, setNotes] = useState('');

  const fetchWishlist = async () => {
    try {
      setLoading(true);
      const res = await api.wishlist.list();
      setItems(res.items || []);
    } catch (err) {
      console.error('Failed to load wishlist:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWishlist();
  }, []);

  const handleDelete = async (id: string) => {
    if (confirm('Are you sure you want to remove this from your wishlist?')) {
      await api.wishlist.delete(id);
      fetchWishlist();
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!species.trim()) return;
    await api.wishlist.add({ species: species.trim(), category, notes: notes.trim() });
    setShowAddModal(false);
    setSpecies('');
    setNotes('');
    fetchWishlist();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-stone-900 font-serif">Plant Wishlist</h1>
        <Button variant="primary" onClick={() => setShowAddModal(true)} icon={<Plus className="w-4 h-4" />}>Add to Wishlist</Button>
      </div>

      {loading ? (
        <p>Loading wishlist...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => (
            <Card key={item.id} className="p-5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-100 rounded-lg text-amber-700">
                  <Star className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-stone-900">{item.species}</h3>
                  <p className="text-xs text-stone-500 capitalize">{item.category}</p>
                </div>
              </div>
              <p className="text-sm text-stone-600">{item.notes}</p>
              <div className="flex items-center justify-between pt-3 border-t">
                <Button variant="ghost" size="sm" icon={<Sprout className="w-4 h-4 text-emerald-600" />} children="" />
                <Button variant="ghost" size="sm" icon={<Trash2 className="w-4 h-4 text-rose-600" />} onClick={() => handleDelete(item.id)} children="" />
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} title="Add Plant to Wishlist">
        <form onSubmit={handleAddSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">Plant Species *</label>
            <input type="text" required value={species} onChange={(e) => setSpecies(e.target.value)} placeholder="e.g. Monstera Thai Constellation" className="w-full text-sm px-3.5 py-2.5 rounded-xl border border-stone-200" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full text-sm px-3 py-2 rounded-xl border border-stone-200">
              <option value="houseplant">Houseplant</option>
              <option value="succulent">Succulent</option>
              <option value="herb">Herb</option>
              <option value="vegetable">Vegetable</option>
              <option value="flower">Flower</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">Notes</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full text-sm px-3.5 py-2 rounded-xl border border-stone-200" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Save to Wishlist</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
