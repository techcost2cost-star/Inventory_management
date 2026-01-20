"use client";
import { useEffect, useState } from "react";
import withAuth from "../../components/withAuth";
import { collection, getDocs, orderBy, query, limit, doc, getDoc, collectionGroup, setDoc } from "firebase/firestore";
import { db } from "../../../firebase/firebaseConfig";
import TransactionForm from "../../components/dashboard/TransactionForm";
import ProductSearch from "../../components/dashboard/ProductSearch";
import RecentActivitySmall from "../../components/dashboard/RecentActivitySmall";
import RecentTransactionsList from "../../components/dashboard/RecentTransactionsList";
import StockSummaryBox from "../../components/dashboard/StockSummaryBox";
import { TransactionRecord } from "../../services/inventoryService";

interface Godown {
    id: string;
    name: string;
    location: string;
    isPrimary?: boolean;
}

interface StockSummary {
    totalItems: number;
    totalQuantity: number;
    totalValue: number;
}

function Dashboard() {
    const [godowns, setGodowns] = useState<Godown[]>([]);
    const [recentTransactions, setRecentTransactions] = useState<TransactionRecord[]>([]);
    const [stockSummary, setStockSummary] = useState<StockSummary | null>(null);
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
        setLoading(true);
        try {
            // 1. Fetch Godowns
            const godownsSnapshot = await getDocs(collection(db, "godowns"));
            const godownsData = godownsSnapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            })) as Godown[];
            // Sort primary first
            godownsData.sort((a, b) => (a.isPrimary ? -1 : 1));
            setGodowns(godownsData);

            // 2. Fetch Transactions
            const transactionsQuery = query(
                collection(db, "transactions"),
                orderBy("timestamp", "desc"),
                limit(20)
            );
            const transactionsSnapshot = await getDocs(transactionsQuery);
            const transactionsData = transactionsSnapshot.docs.map(doc => ({
                ...doc.data(),
            })) as TransactionRecord[];
            setRecentTransactions(transactionsData);

            // 3. Fetch Stock Summary (Optimized)
            const aggRef = doc(db, "metrics", "aggregate");
            const aggDoc = await getDoc(aggRef);

            if (aggDoc.exists()) {
                setStockSummary(aggDoc.data() as StockSummary);
            } else {
                // Initialize Aggregate Document (One-time calculation)
                console.log("Initializing Stock Aggregate Document...");
                const itemsRef = collectionGroup(db, 'items');
                const itemsSnapshot = await getDocs(itemsRef);

                let totalItems = 0;
                let totalQuantity = 0;
                let totalValue = 0;

                itemsSnapshot.forEach(doc => {
                    const data = doc.data();
                    totalItems++;
                    totalQuantity += (data.quantity || 0);
                    totalValue += (data.quantity || 0) * (data.price || 0);
                });

                const newSummary = { totalItems, totalQuantity, totalValue };
                await setDoc(aggRef, newSummary);
                setStockSummary(newSummary);
            }

        } catch (error) {
            console.error("Error fetching dashboard data:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const godownsMap = godowns.reduce((acc, g) => ({ ...acc, [g.id]: g.name }), {});

    const recentInAndTransfer = recentTransactions
        .filter(t => t.type === 'IN' || t.type === 'TRANSFER')
        .slice(0, 10);

    return (
        <div className="min-h-screen bg-gray-50 p-6 md:p-8 h-screen flex flex-col">
            <div className="max-w-7xl mx-auto w-full flex-1 flex flex-col">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full">
                    {/* Left Column */}
                    <div className="space-y-6">
                        <TransactionForm godowns={godowns} onTransactionComplete={fetchData} />
                        <ProductSearch />
                        <RecentActivitySmall transactions={recentInAndTransfer} />
                    </div>

                    {/* Right Column */}
                    <div className="h-full flex flex-col">
                        {/* Stock Summary Box */}
                        {stockSummary && (
                            <StockSummaryBox
                                totalItems={stockSummary.totalItems}
                                totalQuantity={stockSummary.totalQuantity}
                                totalValue={stockSummary.totalValue}
                            />
                        )}
                        <RecentTransactionsList transactions={recentTransactions} godownsMap={godownsMap} />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default withAuth(Dashboard);
