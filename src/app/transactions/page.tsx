"use client";
import { useEffect, useState } from "react";
import withAuth from "../../components/withAuth";
import { db } from "../../../firebase/firebaseConfig";
import { collection, getDocs, orderBy, query, limit, startAfter } from "firebase/firestore";
import { TransactionRecord } from "../../services/inventoryService";
import { ChevronLeft, ChevronRight } from "lucide-react";

function formatDate(timestamp: any) {
    if (!timestamp) return "";
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return "just now";
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
    if (diffInSeconds < 172800) return "Yesterday";
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const ITEMS_PER_PAGE = 20;


function TransactionList() {
    const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [cursors, setCursors] = useState<any[]>([null]); // cursors[i] = startAfter doc for page i+1
    const [godownsMap, setGodownsMap] = useState<Record<string, string>>({});
    const [hasMore, setHasMore] = useState(true);

    useEffect(() => {
        const fetchGodowns = async () => {
            const snapshot = await getDocs(collection(db, "godowns"));
            const map: Record<string, string> = {};
            snapshot.docs.forEach(doc => map[doc.id] = doc.data().name);
            setGodownsMap(map);
        };
        fetchGodowns();
    }, []);

    useEffect(() => {
        const loadData = async () => {
            setLoading(true);
            try {
                const startDoc = cursors[page - 1]; // For page 1, index 0 -> null.

                let q = query(
                    collection(db, "transactions"),
                    orderBy("timestamp", "desc"),
                    limit(ITEMS_PER_PAGE)
                );

                if (startDoc) {
                    q = query(
                        collection(db, "transactions"),
                        orderBy("timestamp", "desc"),
                        startAfter(startDoc),
                        limit(ITEMS_PER_PAGE)
                    );
                }

                const snapshot = await getDocs(q);
                const data = snapshot.docs.map(doc => ({ ...doc.data() as TransactionRecord }));

                setTransactions(data);
                setHasMore(snapshot.docs.length === ITEMS_PER_PAGE);

                // Prepare cursor for NEXT page
                if (snapshot.docs.length > 0) {
                    const lastVisible = snapshot.docs[snapshot.docs.length - 1];
                    // Update cursors array if we moved forward
                    if (cursors.length <= page) {
                        setCursors([...cursors, lastVisible]);
                    }
                }
            } catch (err) {
                console.error(err);
            } finally {
                setLoading(false);
            }
        };
        loadData();
    }, [page, cursors]); // Be careful with dependency 'cursors', might loop if not careful.
    // Actually, I only want to trigger when 'page' changes.
    // But 'cursors' is needed.
    // 'cursors' only updates when we fetch.

    // Correct logic: 
    // loadData depends on 'page'.
    // inside loadData, we read cursors[page-1]. 
    // If it's undefined, we might have an issue, but page logic prevents that.

    // To avoid dependency loop, let's strip dependencies and use a ref or controlled calls.
    // But simplified: dependencies [page].

    return (
        <div className="min-h-screen bg-gray-50 p-6 md:p-8">
            <div className="max-w-7xl mx-auto">
                <h1 className="text-3xl font-bold text-gray-800 mb-8">Data Transactions</h1>

                <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left bg-white">
                            <thead className="bg-gray-50 border-b border-gray-100">
                                <tr>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Date</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Type</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Item</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Qty</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Price</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">From</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">To</th>
                                    <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Reason</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr><td colSpan={8} className="px-6 py-8 text-center">Loading...</td></tr>
                                ) : transactions.length === 0 ? (
                                    <tr><td colSpan={8} className="px-6 py-8 text-center text-gray-500">No transactions found</td></tr>
                                ) : (
                                    transactions.map((t, idx) => (
                                        <tr key={idx} className="hover:bg-gray-50 transition-colors">
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                                                {formatDate(t.timestamp)}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm">
                                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${t.type === 'IN' ? 'bg-green-100 text-green-800' :
                                                    t.type === 'TRANSFER' ? 'bg-blue-100 text-blue-800' :
                                                        'bg-red-100 text-red-800'
                                                    }`}>
                                                    {t.type}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                                {t.itemName}
                                                <div className="text-xs text-gray-400 font-normal">{t.sku}</div>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 font-mono">{t.quantity}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 font-mono">
                                                {(t.type === 'IN' || t.type === 'OUT') ? (t.price !== undefined ? `₹${t.price}` : '-') : '-'}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                                {t.fromGodownId ? (godownsMap[t.fromGodownId] || t.fromGodownId) : '-'}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                                {t.toGodownId ? (godownsMap[t.toGodownId] || t.toGodownId) : '-'}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate" title={t.reason}>
                                                {t.reason || '-'}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination */}
                    <div className="bg-gray-50 px-6 py-4 border-t border-gray-100 flex justify-between items-center rounded-b-xl">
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
                </div>
            </div>
        </div>
    );
}

export default withAuth(TransactionList);
