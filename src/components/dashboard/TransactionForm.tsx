"use client";
import { useState, useEffect, useRef } from "react";
import { useAuth } from "../../context/AuthContext";
import { inventoryService, Item } from "../../services/inventoryService";
import { collection, getDocs, query, where, getDoc, doc, collectionGroup, limit } from "firebase/firestore";
import { db } from "../../../firebase/firebaseConfig";
import { ArrowRightLeft, Download, Upload, Search } from "lucide-react";

interface Godown {
    id: string;
    name: string;
    isPrimary?: boolean;
}

interface Product {
    sku: string;
    name: string;
    quantity: number;
    price?: number;
    category?: string;
}

export default function TransactionForm({ godowns, onTransactionComplete }: { godowns: Godown[], onTransactionComplete: () => void }) {
    const { user, role } = useAuth();

    // If user is a viewer, they should not see this form
    if (role === 'viewer') {
        return null;
    }

    const [mode, setMode] = useState<'TRANSFER' | 'INPUT' | 'SELL'>('TRANSFER');
    const [primaryGodown, setPrimaryGodown] = useState<string>("");

    // Form States
    const [fromGodown, setFromGodown] = useState("");
    const [toGodown, setToGodown] = useState("");

    // Product State
    const [sku, setSku] = useState("");
    const [productSearch, setProductSearch] = useState(""); // For the input
    const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
    const [filteredProducts, setFilteredProducts] = useState<Product[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);

    const [quantity, setQuantity] = useState("");
    const [price, setPrice] = useState("");
    const [category, setCategory] = useState("");
    const [reason, setReason] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        const primary = godowns.find(g => g.isPrimary)?.id;
        if (primary) {
            setPrimaryGodown(primary);
            setFromGodown(primary);
        }

        // Use next available godown as default 'To'
        const next = godowns.find(g => g.id !== primary)?.id;
        if (next) setToGodown(next);
    }, [godowns]);

    useEffect(() => {
        // Fetch products when 'fromGodown' changes (for Transfer/Sell to show available stock)
        if (fromGodown) {
            fetchGodownProducts(fromGodown);
        } else {
            setAvailableProducts([]);
        }
    }, [fromGodown]);

    useEffect(() => {
        if (productSearch) {
            const query = productSearch.toLowerCase();
            const filtered = availableProducts.filter(p =>
                p.name.toLowerCase().includes(query) || p.sku.toLowerCase().includes(query)
            );
            setFilteredProducts(filtered);
        } else {
            setFilteredProducts(availableProducts);
        }
    }, [productSearch, availableProducts]);

    useEffect(() => {
        // Auto-populate when manually typing SKU in INPUT mode
        if (mode === 'INPUT' && sku) {
            const match = availableProducts.find(p => p.sku.toLowerCase() === sku.toLowerCase());
            if (match) {
                setProductSearch(match.name);
                if (match.price !== undefined) setPrice(match.price.toString());
                if (match.category) setCategory(match.category);
            }
        }
    }, [sku, mode, availableProducts]);

    const fetchGodownProducts = async (godownId: string) => {
        try {
            const q = query(collection(db, `godowns/${godownId}/items`));
            const snapshot = await getDocs(q);
            const products = snapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    sku: data.sku,
                    name: data.name,
                    quantity: data.quantity,
                    price: data.price,
                    category: data.category
                } as Product;
            });
            setAvailableProducts(products);
            setFilteredProducts(products);
        } catch (err) {
            console.error("Error fetching products:", err);
        }
    };

    const handleProductSelect = (product: Product) => {
        setSku(product.sku);
        setProductSearch(product.name);
        if (mode === 'INPUT') {
            if (product.price !== undefined) setPrice(product.price.toString());
            if (product.category) setCategory(product.category);
        }
        setShowSuggestions(false);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setSuccess("");
        setLoading(true);

        if (!user) return;

        try {
            const qty = parseInt(quantity);
            if (!sku) throw new Error("SKU is required");

            const finalSku = sku.trim();

            if (mode === 'TRANSFER') {
                if (!fromGodown || !toGodown) throw new Error("Select source and destination godowns");
                if (fromGodown === toGodown) throw new Error("Source and destination cannot be same");

                await inventoryService.transferItem(
                    fromGodown,
                    toGodown,
                    finalSku,
                    qty,
                    reason || "Transfer",
                    user.uid,
                    user.email || ""
                );
                setSuccess("Transfer successful");
            } else if (mode === 'INPUT') {
                if (!fromGodown) throw new Error("Select target godown");

                // Check for Global SKU Consistency
                // Ensure this SKU isn't already used for a different product name
                const skuQuery = query(collectionGroup(db, 'items'), where('sku', '==', finalSku), limit(1));
                const skuSnapshot = await getDocs(skuQuery);

                if (!skuSnapshot.empty) {
                    const existingItem = skuSnapshot.docs[0].data() as Item;
                    const existingName = existingItem.name;
                    // Case-insensitive comparison
                    if (existingName.toLowerCase() !== productSearch.toLowerCase()) {
                        throw new Error(`SKU "${finalSku}" is already assigned to product "${existingName}". Please use the correct name or a different SKU.`);
                    }
                }

                await inventoryService.addItem(
                    fromGodown,
                    {
                        sku: finalSku,
                        name: productSearch,
                        quantity: qty,
                        category: category || "General",
                        price: Number(price) || 0
                    },
                    user.uid,
                    user.email || ""
                );
                setSuccess("Input successful");
            } else if (mode === 'SELL') {
                if (!fromGodown) throw new Error("Select source godown");

                await inventoryService.removeItem(
                    fromGodown,
                    finalSku,
                    qty,
                    reason || "Sold",
                    user.uid,
                    user.email || "",
                    Number(price) || 0
                );
                setSuccess("Sold successfully");
            }

            setQuantity("");
            setPrice("");
            setCategory("");
            setReason("");
            onTransactionComplete();
            fetchGodownProducts(fromGodown);
        } catch (err: any) {
            console.error("Transaction Error:", err);

            // Handle Firestore Index Error (hide link from UI)
            if (err.code === 'failed-precondition') {
                setError("System Configuration Error: Missing Search Index. (See console for details)");
            }
            // Handle String Errors (from service)
            else if (typeof err === 'string') {
                setError(err);
            }
            // Handle Standard Errors
            else {
                setError(err.message || "Transaction failed");
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
            {/* Toggle Buttons */}
            <div className="flex gap-2 mb-6 bg-gray-100 p-1 rounded-lg">
                <button
                    onClick={() => setMode('TRANSFER')}
                    className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition ${mode === 'TRANSFER' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                        }`}
                >
                    <ArrowRightLeft size={16} /> Transfer
                </button>
                <button
                    onClick={() => setMode('INPUT')}
                    className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition ${mode === 'INPUT' ? 'bg-white text-green-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                        }`}
                >
                    <Download size={16} /> Input
                </button>
                <button
                    onClick={() => setMode('SELL')}
                    className={`flex-1 py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition ${mode === 'SELL' ? 'bg-white text-red-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                        }`}
                >
                    <Upload size={16} /> Sell
                </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
                <div className={`grid gap-4 ${mode === 'TRANSFER' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                            {mode === 'TRANSFER' ? 'From Godown' : (mode === 'INPUT' ? 'Target Godown' : 'From Godown')}
                        </label>
                        <select
                            value={fromGodown}
                            onChange={(e) => setFromGodown(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-gray-50 text-black"
                            required
                        >
                            <option value="">Select Godown</option>
                            {godowns.map(g => (
                                <option key={g.id} value={g.id}>{g.name} {g.isPrimary ? '(Primary)' : ''}</option>
                            ))}
                        </select>
                    </div>

                    {mode === 'TRANSFER' && (
                        <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">To Godown</label>
                            <select
                                value={toGodown}
                                onChange={(e) => setToGodown(e.target.value)}
                                className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-gray-50 text-black"
                                required
                            >
                                <option value="">Select Godown</option>
                                {godowns.map(g => (
                                    <option key={g.id} value={g.id} disabled={g.id === fromGodown}>{g.name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                {/* SKU and Product/Search Combined */}
                <div className="grid grid-cols-2 gap-4">
                    <div className="relative">
                        <label className="block text-xs font-medium text-gray-500 mb-1">Product Name / Search</label>
                        <div className="relative">
                            <input
                                type="text"
                                value={productSearch}
                                onChange={(e) => {
                                    setProductSearch(e.target.value);
                                    setShowSuggestions(true);
                                }}
                                onFocus={() => setShowSuggestions(true)}
                                className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black pr-8"
                                placeholder="Search product..."
                                required
                            />
                            {(mode === 'TRANSFER' || mode === 'SELL') && (
                                <Search size={14} className="absolute right-3 top-2.5 text-gray-400" />
                            )}
                        </div>

                        {/* Suggestions Dropdown */}
                        {showSuggestions && filteredProducts.length > 0 && (
                            <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-md shadow-lg max-h-60 overflow-auto">
                                {filteredProducts.map(p => (
                                    <div
                                        key={p.sku}
                                        className="px-4 py-2 text-sm text-gray-700 hover:bg-indigo-50 cursor-pointer flex justify-between"
                                        onClick={() => handleProductSelect(p)}
                                    >
                                        <span>{p.name}</span>
                                        <span className="text-xs text-gray-500">Qty: {p.quantity}</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        {showSuggestions && (
                            <div className="fixed inset-0 z-0 bg-transparent" onClick={() => setShowSuggestions(false)} />
                        )}
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">SKU</label>
                        <input
                            type="text"
                            value={sku}
                            onChange={(e) => setSku(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black font-mono"
                            placeholder="Stock Keeping Unit"
                            required
                        />
                    </div>
                </div>

                {/* Second Row of Inputs */}
                <div className="grid grid-cols-4 gap-4">
                    <div className="col-span-1">
                        <label className="block text-xs font-medium text-gray-500 mb-1">Quantity</label>
                        <input
                            type="number"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black"
                            placeholder="0"
                            min="1"
                            required
                        />
                    </div>
                    {(mode === 'INPUT' || mode === 'SELL') && (
                        <>
                            <div className="col-span-1">
                                <label className="block text-xs font-medium text-gray-500 mb-1">Price</label>
                                <input
                                    type="number"
                                    value={price}
                                    onChange={(e) => setPrice(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black"
                                    placeholder="0.00"
                                    min="0"
                                    step="0.01"
                                    required
                                />
                            </div>
                            <div className="col-span-1">
                                <label className="block text-xs font-medium text-gray-500 mb-1">Category</label>
                                <input
                                    type="text"
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black"
                                    placeholder="e.g. Electronics"
                                />
                            </div>
                        </>
                    )}

                    <div className={(mode === 'INPUT' || mode === 'SELL') ? "col-span-1" : "col-span-3"}>
                        <label className="block text-xs font-medium text-gray-500 mb-1">Reason (Optional)</label>
                        <input
                            type="text"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 text-black"
                            placeholder={mode === 'TRANSFER' ? 'e.g. Restock' : 'e.g. New Stock'}
                        />
                    </div>
                </div>

                {error && <p className="text-xs text-red-500">{error}</p>}
                {success && <p className="text-xs text-green-500">{success}</p>}

                <button
                    type="submit"
                    disabled={loading}
                    className={`w-full py-2.5 rounded-lg text-white font-medium shadow-md transition transform active:scale-95 ${loading ? 'opacity-70 cursor-not-allowed' : ''
                        } ${mode === 'TRANSFER' ? 'bg-indigo-600 hover:bg-indigo-700' :
                            mode === 'INPUT' ? 'bg-green-600 hover:bg-green-700' :
                                'bg-red-600 hover:bg-red-700'
                        }`}
                >
                    {loading ? 'Processing...' : mode}
                </button>
            </form>
        </div>
    );
}
