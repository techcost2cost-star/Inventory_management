"use client";
import React, { useState, useEffect } from "react";
import { collection, getDocs, query, collectionGroup, where, limit, startAfter, orderBy, doc, getDoc } from "firebase/firestore";
import { db } from "../../../firebase/firebaseConfig";
import withAuth from "../../components/withAuth";
import { Search, Package, MapPin, Loader2, Download, ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import * as XLSX from 'xlsx';

// Interface for Stock Item
interface StockItem {
    id: string; // The item SKU is usually the ID in our structure
    sku: string;
    name: string;
    quantity: number;
    price: number;
    category?: string;
    godownId?: string;
    godownName?: string;
}

function StocksPage() {
    const [stocks, setStocks] = useState<StockItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [queryText, setQueryText] = useState("");
    const [page, setPage] = useState(1);
    const [cursors, setCursors] = useState<any[]>([null]); // cursors[i] = startAfter doc for page i+1
    const [hasMore, setHasMore] = useState(true);

    const [searching, setSearching] = useState(false);
    const [searchType, setSearchType] = useState<'name' | 'category'>('name');

    // Active Search State (committed on Search click)
    const [activeQuery, setActiveQuery] = useState("");
    const [activeSearchType, setActiveSearchType] = useState<'name' | 'category'>('name');

    const [godownsMap, setGodownsMap] = useState<Record<string, string>>({});

    // Derived values for summary
    const totalQuantity = stocks.reduce((acc, item) => acc + item.quantity, 0);
    const totalValue = stocks.reduce((acc, item) => acc + (item.price * item.quantity), 0);

    const router = useRouter();
    const PAGE_SIZE = 20;

    // 1. Fetch Godown Names on Mount
    useEffect(() => {
        const fetchGodowns = async () => {
            try {
                const snapshot = await getDocs(collection(db, "godowns"));
                const map: Record<string, string> = {};
                snapshot.docs.forEach(d => map[d.id] = d.data().name);
                setGodownsMap(map);
            } catch (err) {
                console.error("Error fetching godowns:", err);
            }
        };
        fetchGodowns();
    }, []);

    // 2. Fetch Initial Stocks (or search results)
    const fetchStocks = async () => {
        setLoading(true);
        try {
            let q;
            // Collection Group Query 'items'
            const itemsCollectionGroup = collectionGroup(db, 'items');
            const startDoc = cursors[page - 1]; // For page 1, index 0 -> null

            // Use activeQuery for fetching
            if (activeQuery.trim()) {
                // Search Logic (Case Insensitive)
                const searchLower = activeQuery.toLowerCase();
                const searchField = activeSearchType === 'name' ? 'nameLowerCase' : 'categoryLowerCase';

                q = query(
                    itemsCollectionGroup,
                    where(searchField, '>=', searchLower),
                    where(searchField, '<=', searchLower + '\uf8ff'),
                    limit(PAGE_SIZE)
                );
            } else {
                // Default List Logic with pagination
                if (startDoc) {
                    q = query(
                        itemsCollectionGroup,
                        orderBy('name'),
                        startAfter(startDoc),
                        limit(PAGE_SIZE)
                    );
                } else {
                    q = query(
                        itemsCollectionGroup,
                        orderBy('name'),
                        limit(PAGE_SIZE)
                    );
                }
            }

            const snapshot = await getDocs(q);

            // Map results
            const fetchedItems: StockItem[] = snapshot.docs.map(docSnapshot => {
                const data = docSnapshot.data();
                // Extract Godown ID from parent path: godowns/{godownId}/items/{itemId}
                const godownId = docSnapshot.ref.parent.parent?.id;

                return {
                    id: docSnapshot.id,
                    sku: data.sku,
                    name: data.name,
                    quantity: data.quantity,
                    price: data.price,
                    category: data.category,
                    godownId: godownId,
                    godownName: godownId ? (godownsMap[godownId] || godownId) : 'Unknown'
                };
            });

            setStocks(fetchedItems);
            setHasMore(snapshot.docs.length === PAGE_SIZE);

            // Update cursors for next page
            if (snapshot.docs.length > 0) {
                const lastDoc = snapshot.docs[snapshot.docs.length - 1];
                if (cursors.length <= page) {
                    setCursors([...cursors, lastDoc]);
                }
            }

        } catch (error: any) {
            console.error("Error fetching stocks:", error);
            if (error.code === 'failed-precondition') {
                alert("Missing Index. Check console for the link to create it.");
            }
        } finally {
            setLoading(false);
            setSearching(false);
        }
    };

    // Effect for Initial Load and Page Changes (Re-fetch when page or active search changes)
    useEffect(() => {
        fetchStocks();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, activeQuery, activeSearchType]);

    // Handle Search
    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setPage(1);
        setCursors([null]);
        setSearching(true);

        // Commit current input values to active state logic
        setActiveQuery(queryText);
        setActiveSearchType(searchType);

        // useEffect will trigger fetchStocks because activeQuery/activeSearchType changes
        // But if they are SAME as before, useEffect won't trigger. 
        // In that case, we might want to force fetch? 
        // For now, let's assume changing param triggers it, or same param doesn't need refresh.
        // To be safe for "Refresh" behavior: 
        if (queryText === activeQuery && searchType === activeSearchType && page === 1) {
            fetchStocks();
        }
    };

    // Download to Excel
    const downloadToExcel = () => {
        // Prepare data for Excel
        const excelData = stocks.map(item => ({
            'Product Name': item.name,
            'SKU': item.sku,
            'Quantity': item.quantity,
            'Price': item.price,
            'Category': item.category || 'N/A',
            'Godown': godownsMap[item.godownId || ""] || "Unknown"
        }));

        // Create worksheet
        const ws = XLSX.utils.json_to_sheet(excelData);

        // Create workbook
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, `Stocks Page ${page}`);

        // Download
        XLSX.writeFile(wb, `stocks_page_${page}_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    // Update names when godown map is ready (if stocks loaded first)
    // Actually our render logic uses the map directly, so just trigger re-render is enough.
    // React state update does that.

    return (
        <div className="min-h-screen bg-gray-50 p-6 md:p-8">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900">All Stocks</h1>
                        <p className="text-gray-500">Manage and view inventory across all godowns</p>
                    </div>

                    <div className="flex gap-2 w-full md:w-auto">
                        <div className="relative flex-1 md:w-96 flex gap-2">
                            <select
                                value={searchType}
                                onChange={(e) => setSearchType(e.target.value as 'name' | 'category')}
                                className="px-3 py-2 border rounded-xl focus:ring-2 focus:ring-blue-500 bg-white text-sm text-black"
                            >
                                <option value="name">Product</option>
                                <option value="category">Category</option>
                            </select>
                            <form onSubmit={handleSearch} className="relative flex-1">
                                <input
                                    type="text"
                                    value={queryText}
                                    onChange={(e) => setQueryText(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2 border rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-black shadow-sm"
                                    placeholder={searchType === 'name' ? "product name..." : "Search by category..."}
                                />
                                <Search className="absolute left-3 top-2.5 text-gray-400" size={18} />
                                <button
                                    type="submit"
                                    className="absolute right-2 top-1.5 px-3 py-1 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition"
                                >
                                    Search
                                </button>
                            </form>
                        </div>

                        <button
                            onClick={downloadToExcel}
                            disabled={stocks.length === 0}
                            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl hover:bg-green-700 transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                            title="Download current page to Excel"
                        >
                            <Download size={18} />
                            <span className="hidden md:inline">Excel</span>
                        </button>
                    </div>
                </div>

                {/* Search Summary Box */}
                {(activeQuery.trim().length > 0) && (
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-6 flex flex-col md:flex-row gap-6 md:items-center">
                        <div>
                            <span className="text-sm text-blue-600 font-medium uppercase tracking-wide">Included Items</span>
                            <div className="text-2xl font-bold text-gray-900">{stocks.length}</div>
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

                {/* Content */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                    {/* Header Row (Desktop) */}
                    <div className="hidden md:grid grid-cols-12 gap-4 p-4 bg-gray-50 border-b border-gray-100 font-medium text-gray-500 text-sm">
                        <div className="col-span-4">Product Name</div>
                        <div className="col-span-1">SKU</div>
                        <div className="col-span-1 text-right">Qty</div>
                        <div className="col-span-1 text-right">Price</div>
                        <div className="col-span-2 text-right">Category</div>
                        <div className="col-span-3 text-right">Godown</div>
                    </div>

                    {/* Loading Initial */}
                    {loading && !stocks.length && (
                        <div className="p-8 text-center text-gray-500 flex flex-col items-center">
                            <Loader2 className="animate-spin mb-2" />
                            Loading stocks...
                        </div>
                    )}

                    {/* Empty State */}
                    {!loading && stocks.length === 0 && (
                        <div className="p-12 text-center text-gray-400">
                            <Package size={48} className="mx-auto mb-3 opacity-20" />
                            <p>No stock items found.</p>
                        </div>
                    )}

                    {/* List */}
                    <div className="divide-y divide-gray-100">
                        {stocks.map((item) => (
                            <div
                                key={`${item.godownId}-${item.sku}`}
                                className="p-4 hover:bg-gray-50 transition flex flex-col md:grid md:grid-cols-12 gap-2 md:gap-4 items-start md:items-center"
                            >
                                {/* Mobile: Name & SKU */}
                                <div className="col-span-4 w-full pr-2">
                                    <h3 className="font-semibold text-gray-900 break-words">{item.name}</h3>
                                    <span className="md:hidden text-xs text-gray-500 break-all">SKU: {item.sku}</span>
                                </div>

                                {/* Desktop SKU */}
                                <div className="col-span-1 hidden md:block text-sm font-mono text-gray-500 break-all">
                                    {item.sku}
                                </div>

                                {/* Quantity */}
                                <div className="col-span-1 w-full flex justify-between md:justify-end items-center">
                                    <span className="md:hidden text-sm text-gray-500">Quantity:</span>
                                    <span className={`font-medium ${item.quantity < 10 ? 'text-red-600' : 'text-gray-900'}`}>
                                        {item.quantity}
                                    </span>
                                </div>

                                {/* Price */}
                                <div className="col-span-1 w-full flex justify-between md:justify-end items-center">
                                    <span className="md:hidden text-sm text-gray-500">Price:</span>
                                    <span className="text-gray-600">₹{item.price}</span>
                                </div>
                                {/* Category */}
                                <div className="col-span-2 w-full flex justify-between md:justify-end items-center">
                                    <span className="md:hidden text-sm text-gray-500">Category:</span>
                                    <span className="text-gray-600 text-sm break-words text-right">{item.category || '-'}</span>
                                </div>

                                {/* Godown */}
                                <div className="col-span-3 w-full flex justify-between md:justify-end items-center">
                                    <span className="md:hidden text-sm text-gray-500">Location:</span>
                                    <div className="flex items-center text-sm text-blue-600 bg-blue-50 px-2 py-1 rounded-full max-w-full justify-end h-auto">
                                        <MapPin size={12} className="mr-1 shrink-0" />
                                        <span className="break-words text-right">
                                            {godownsMap[item.godownId || ""] || "Loading..."}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Pagination Controls */}
                {stocks.length > 0 && (
                    <div className="p-4 border-t border-gray-100 flex justify-between items-center bg-gray-50">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1 || loading}
                            className={`flex items-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium bg-white hover:bg-gray-50 ${page === 1 || loading ? 'opacity-50 cursor-not-allowed' : 'text-gray-700'
                                }`}
                        >
                            <ChevronLeft size={16} className="mr-1" /> Previous
                        </button>
                        <span className="text-sm text-gray-600">
                            Page {page}
                        </span>
                        <button
                            onClick={() => setPage(p => p + 1)}
                            disabled={!hasMore || loading}
                            className={`flex items-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium bg-white hover:bg-gray-50 ${!hasMore || loading ? 'opacity-50 cursor-not-allowed' : 'text-gray-700'
                                }`}
                        >
                            Next <ChevronRight size={16} className="ml-1" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

export default withAuth(StocksPage);
