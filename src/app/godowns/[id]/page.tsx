"use client";
import React, { useEffect, useState } from "react";
import withAuth from "../../../components/withAuth";
import { useAuth } from "../../../context/AuthContext";
import { db } from "../../../../firebase/firebaseConfig";
import { doc, getDoc, collection, getDocs, query, limit, startAfter, orderBy, where } from "firebase/firestore";
import { inventoryService, Item } from "../../../services/inventoryService";
import { useParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

const ITEMS_PER_PAGE = 10;

function GodownDetail() {
    const { id } = useParams() as { id: string };
    const { user, role } = useAuth();
    const [godownName, setGodownName] = useState("");
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);

    // Search State
    const [queryText, setQueryText] = useState("");
    const [searchType, setSearchType] = useState<'name' | 'category'>('name');
    const [searching, setSearching] = useState(false);

    // Active Search State
    const [activeQuery, setActiveQuery] = useState("");
    const [activeSearchType, setActiveSearchType] = useState<'name' | 'category'>('name');

    // Derived values for summary
    const totalQuantity = items.reduce((acc, item) => acc + item.quantity, 0);
    const totalValue = items.reduce((acc, item) => acc + (item.price * item.quantity), 0);

    // Pagination State
    const [page, setPage] = useState(1);
    const [cursors, setCursors] = useState<any[]>([null]);
    const [hasMore, setHasMore] = useState(true);

    // Modal States
    const [showAddModal, setShowAddModal] = useState(false);
    const [newItem, setNewItem] = useState<Partial<Item>>({ sku: "", name: "", quantity: 0, category: "", price: 0 });

    const [showTransferModal, setShowTransferModal] = useState(false);
    const [transferData, setTransferData] = useState({ toGodownId: "", quantity: 0, reason: "" });
    const [selectedItemForTransfer, setSelectedItemForTransfer] = useState<Item | null>(null);

    const [allGodowns, setAllGodowns] = useState<{ id: string, name: string }[]>([]);

    // Edit Modal States
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingItem, setEditingItem] = useState<Item | null>(null);

    useEffect(() => {
        if (id) {
            fetchGodownDetails();
            if (role === 'admin' || role === 'manager') {
                fetchAllGodowns(); // For transfer dropdown
            }
        }
    }, [id, role]);

    useEffect(() => {
        if (id) {
            fetchItems();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, page, activeQuery, activeSearchType]);

    const fetchGodownDetails = async () => {
        const docRef = doc(db, "godowns", id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            setGodownName(docSnap.data().name);
        }
    };

    const fetchItems = async () => {
        setLoading(true);
        try {
            const startDoc = cursors[page - 1];
            let q;

            if (activeQuery.trim()) {
                // Search Logic
                const searchLower = activeQuery.toLowerCase();
                const searchField = activeSearchType === 'name' ? 'nameLowerCase' : 'categoryLowerCase';

                q = query(
                    collection(db, `godowns/${id}/items`),
                    where(searchField, '>=', searchLower),
                    where(searchField, '<=', searchLower + '\uf8ff'),
                    limit(ITEMS_PER_PAGE)
                );
            } else {
                // Default List
                q = query(
                    collection(db, `godowns/${id}/items`),
                    orderBy("name"),
                    limit(ITEMS_PER_PAGE)
                );

                if (startDoc) {
                    q = query(
                        collection(db, `godowns/${id}/items`),
                        orderBy("name"),
                        startAfter(startDoc),
                        limit(ITEMS_PER_PAGE)
                    );
                }
            }

            const querySnapshot = await getDocs(q);
            const itemsData = querySnapshot.docs.map(doc => doc.data() as Item);

            setItems(itemsData);
            setHasMore(querySnapshot.docs.length === ITEMS_PER_PAGE);

            if (querySnapshot.docs.length > 0) {
                const lastVisible = querySnapshot.docs[querySnapshot.docs.length - 1];
                if (cursors.length <= page) {
                    setCursors([...cursors, lastVisible]);
                }
            }
        } catch (error) {
            console.error("Error fetching items:", error);
        } finally {
            setLoading(false);
        }
    };

    const fetchAllGodowns = async () => {
        const querySnapshot = await getDocs(collection(db, "godowns"));
        const godowns = querySnapshot.docs
            .map(doc => ({ id: doc.id, name: doc.data().name }))
            .filter(g => g.id !== id); // Exclude current godown
        setAllGodowns(godowns);
    };

    const handleAddItem = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newItem.sku || !newItem.name || !user?.email) return;

        try {
            await inventoryService.addItem(id, newItem as Item, user.uid, user.email);
            setNewItem({ sku: "", name: "", quantity: 0, category: "", price: 0 });
            setShowAddModal(false);
            // Reset pagination to first page to see new item or just re-fetch
            setPage(1);
            setCursors([null]);
            fetchItems();
        } catch (error) {
            alert("Failed to add item: " + error);
        }
    };

    const handleTransfer = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedItemForTransfer || !transferData.toGodownId || !user?.email) return;

        try {
            await inventoryService.transferItem(
                id,
                transferData.toGodownId,
                selectedItemForTransfer.sku,
                Number(transferData.quantity),
                transferData.reason,
                user.uid,
                user.email
            );
            setShowTransferModal(false);
            setTransferData({ toGodownId: "", quantity: 0, reason: "" });
            fetchItems();
        } catch (error) {
            alert("Transfer failed: " + error);
        }
    };

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setPage(1);
        setCursors([null]);
        setSearching(true);
        setActiveQuery(queryText);
        setActiveSearchType(searchType);

        if (queryText === activeQuery && searchType === activeSearchType && page === 1) {
            fetchItems();
        }
    };

    const handleEditItem = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingItem || !user?.email) return;

        try {
            await inventoryService.updateItem(
                id,
                editingItem.sku,
                {
                    name: editingItem.name,
                    category: editingItem.category,
                    price: Number(editingItem.price),
                    quantity: Number(editingItem.quantity)
                },
                user.uid,
                user.email
            );
            setShowEditModal(false);
            setEditingItem(null);
            fetchItems();
        } catch (error) {
            alert("Failed to update item: " + error);
        }
    };

    const handleDelete = async (sku: string) => {
        if (!user?.email) return;
        if (confirm("Are you sure you want to delete this item? This action cannot be undone.")) {
            try {
                await inventoryService.deleteItem(id, sku, user.uid, user.email);
                fetchItems();
            } catch (error) {
                alert("Failed to delete item: " + error);
            }
        }
    };

    if (loading && page === 1 && items.length === 0) return <div className="p-8">Loading...</div>;

    return (
        <div className="min-h-screen bg-gray-100 p-8">
            <div className="max-w-7xl mx-auto">
                <div className="flex justify-between items-center mb-8">
                    <h1 className="text-3xl font-bold text-gray-800">{godownName} Inventory</h1>
                    <div className="flex flex-col md:flex-row gap-4 items-center">
                        <div className="flex gap-2 w-full md:w-auto">
                            <select
                                value={searchType}
                                onChange={(e) => setSearchType(e.target.value as 'name' | 'category')}
                                className="px-3 py-2 border rounded-xl focus:ring-2 focus:ring-blue-500 bg-white text-sm text-black w-28"
                            >
                                <option value="name">Product</option>
                                <option value="category">Category</option>
                            </select>
                            <form onSubmit={handleSearch} className="relative flex-1 md:w-64">
                                <input
                                    type="text"
                                    value={queryText}
                                    onChange={(e) => setQueryText(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2 border rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-black shadow-sm"
                                    placeholder={searchType === 'name' ? "Search product..." : "Search category..."}
                                />
                                <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
                            </form>
                            <button
                                onClick={handleSearch}
                                className="px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition"
                            >
                                Search
                            </button>
                        </div>

                        {(role === 'admin' || role === 'manager') && (
                            <button
                                onClick={() => setShowAddModal(true)}
                                className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition whitespace-nowrap"
                            >
                                Add Item
                            </button>
                        )}
                    </div>
                </div>

                {/* Search Summary Box */}
                {(activeQuery.trim().length > 0) && (
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-6 flex flex-col md:flex-row gap-6 md:items-center">
                        <div>
                            <span className="text-sm text-blue-600 font-medium uppercase tracking-wide">Included Items</span>
                            <div className="text-2xl font-bold text-gray-900">{items.length}</div>
                        </div>
                        <div className="h-full w-px bg-blue-200 hidden md:block"></div>
                        <div>
                            <span className="text-sm text-blue-600 font-medium uppercase tracking-wide">Total Quantity</span>
                            <div className="text-2xl font-bold text-gray-900">{totalQuantity} <span className="text-base font-normal text-gray-500">units</span></div>
                        </div>
                        <div className="h-full w-px bg-blue-200 hidden md:block"></div>
                        <div>
                            <span className="text-sm text-blue-600 font-medium uppercase tracking-wide">Total Value</span>
                            <div className="text-2xl font-bold text-gray-900">₹{totalValue.toLocaleString()}</div>
                        </div>
                    </div>
                )}

                <div className="bg-white rounded-lg shadow overflow-hidden mb-6">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                            <tr>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SKU</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Price</th>
                                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
                                {(role === 'admin' || role === 'manager') && (
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {items.map((item) => (
                                <tr key={item.sku}>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.sku}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{item.name}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.category}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.price}</td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-800 font-bold">{item.quantity}</td>
                                    {(role === 'admin' || role === 'manager') && (
                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                            <button
                                                onClick={() => {
                                                    setEditingItem(item);
                                                    setShowEditModal(true);
                                                }}
                                                className="text-blue-600 hover:text-blue-900 mr-4"
                                            >
                                                Edit
                                            </button>
                                            <button
                                                onClick={() => {
                                                    setSelectedItemForTransfer(item);
                                                    setShowTransferModal(true);
                                                }}
                                                className="text-indigo-600 hover:text-indigo-900 mr-4"
                                            >
                                                Transfer
                                            </button>
                                            <button
                                                onClick={() => handleDelete(item.sku)}
                                                className="text-red-600 hover:text-red-900"
                                            >
                                                Delete
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Controls */}
                <div className="flex justify-between items-center bg-gray-50 p-4 rounded-lg shadow-sm border border-gray-200">
                    <button
                        onClick={() => setPage(p => Math.max(1, p - 1))}
                        disabled={page === 1 || loading}
                        className={`flex items-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium bg-white hover:bg-gray-50 ${page === 1 || loading ? 'opacity-50 cursor-not-allowed' : 'text-gray-700'}`}
                    >
                        <ChevronLeft size={16} className="mr-1" /> Previous
                    </button>
                    <span className="text-sm text-gray-600">
                        Page {page}
                    </span>
                    <button
                        onClick={() => setPage(p => p + 1)}
                        disabled={!hasMore || loading}
                        className={`flex items-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium bg-white hover:bg-gray-50 ${!hasMore || loading ? 'opacity-50 cursor-not-allowed' : 'text-gray-700'}`}
                    >
                        Next <ChevronRight size={16} className="ml-1" />
                    </button>
                </div>

                {/* Add Item Modal */}
                {showAddModal && (
                    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg p-8 w-full max-w-md">
                            <h2 className="text-2xl font-bold mb-4">Add Inventory Item</h2>
                            <form onSubmit={handleAddItem}>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="mb-4">
                                        <label className="block text-gray-700 mb-2">SKU</label>
                                        <input type="text" value={newItem.sku} onChange={e => setNewItem({ ...newItem, sku: e.target.value })} className="w-full px-3 py-2 border rounded text-black" required />
                                    </div>
                                    <div className="mb-4">
                                        <label className="block text-gray-700 mb-2">Name</label>
                                        <input type="text" value={newItem.name} onChange={e => setNewItem({ ...newItem, name: e.target.value })} className="w-full px-3 py-2 border rounded text-black" required />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="mb-4">
                                        <label className="block text-gray-700 mb-2">Quantity</label>
                                        <input type="number" value={newItem.quantity} onChange={e => setNewItem({ ...newItem, quantity: Number(e.target.value) })} className="w-full px-3 py-2 border rounded text-black" required />
                                    </div>
                                    <div className="mb-4">
                                        <label className="block text-gray-700 mb-2">Price</label>
                                        <input type="number" value={newItem.price} onChange={e => setNewItem({ ...newItem, price: Number(e.target.value) })} className="w-full px-3 py-2 border rounded text-black" required />
                                    </div>
                                </div>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Category</label>
                                    <input type="text" value={newItem.category} onChange={e => setNewItem({ ...newItem, category: e.target.value })} className="w-full px-3 py-2 border rounded text-black" />
                                </div>

                                <div className="flex justify-end gap-2 mt-4">
                                    <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-gray-600">Cancel</button>
                                    <button type="submit" className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700">Add Item</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Transfer Modal */}
                {showTransferModal && selectedItemForTransfer && (
                    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg p-8 w-full max-w-md">
                            <h2 className="text-2xl font-bold mb-2">Transfer Stock</h2>
                            <p className="mb-4 text-gray-600">Transferring: <strong>{selectedItemForTransfer.name}</strong> ({selectedItemForTransfer.sku})</p>

                            <form onSubmit={handleTransfer}>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">To Godown</label>
                                    <select
                                        value={transferData.toGodownId}
                                        onChange={e => setTransferData({ ...transferData, toGodownId: e.target.value })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        required
                                    >
                                        <option value="">Select Godown</option>
                                        {allGodowns.map(g => (
                                            <option key={g.id} value={g.id}>{g.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Quantity (Max: {selectedItemForTransfer.quantity})</label>
                                    <input
                                        type="number"
                                        max={selectedItemForTransfer.quantity}
                                        min={1}
                                        value={transferData.quantity}
                                        onChange={e => setTransferData({ ...transferData, quantity: Number(e.target.value) })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        required
                                    />
                                </div>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Reason (optional)</label>
                                    <input
                                        type="text"
                                        value={transferData.reason}
                                        onChange={e => setTransferData({ ...transferData, reason: e.target.value })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        placeholder="e.g. Stock balancing"

                                    />
                                </div>

                                <div className="flex justify-end gap-2 mt-4">
                                    <button type="button" onClick={() => setShowTransferModal(false)} className="px-4 py-2 text-gray-600">Cancel</button>
                                    <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700">Transfer</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Edit Modal */}
                {showEditModal && editingItem && (
                    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg p-8 w-full max-w-md">
                            <h2 className="text-2xl font-bold mb-4">Edit Item</h2>
                            <form onSubmit={handleEditItem}>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Name</label>
                                    <input
                                        type="text"
                                        value={editingItem.name}
                                        onChange={e => setEditingItem({ ...editingItem, name: e.target.value })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        required
                                    />
                                </div>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Category</label>
                                    <input
                                        type="text"
                                        value={editingItem.category}
                                        onChange={e => setEditingItem({ ...editingItem, category: e.target.value })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                    />
                                </div>
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Price</label>
                                    <input
                                        type="number"
                                        value={editingItem.price}
                                        onChange={e => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        required
                                    />
                                </div>
                                {/* Optional: Allow quantity edit here or force transaction? keeping it editable for corrections */}
                                <div className="mb-4">
                                    <label className="block text-gray-700 mb-2">Quantity</label>
                                    <input
                                        type="number"
                                        value={editingItem.quantity}
                                        onChange={e => setEditingItem({ ...editingItem, quantity: Number(e.target.value) })}
                                        className="w-full px-3 py-2 border rounded text-black"
                                        required
                                    />
                                </div>

                                <div className="flex justify-end gap-2 mt-4">
                                    <button type="button" onClick={() => setShowEditModal(false)} className="px-4 py-2 text-gray-600">Cancel</button>
                                    <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700">Save Changes</button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
}

export default withAuth(GodownDetail);
