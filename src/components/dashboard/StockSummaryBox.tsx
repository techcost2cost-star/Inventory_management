
interface StockSummaryBoxProps {
    totalItems: number;
    totalQuantity: number;
    totalValue: number;
}

export default function StockSummaryBox({ totalItems, totalQuantity, totalValue }: StockSummaryBoxProps) {
    return (
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-6 flex flex-col md:flex-row gap-6 md:items-center shadow-sm">
            <div>
                <span className="text-xs text-blue-600 font-medium uppercase tracking-wide">Included Items</span>
                <div className="text-xl font-bold text-gray-900">{totalItems}</div>
            </div>
            <div className="h-8 w-px bg-blue-200 hidden md:block"></div>
            <div>
                <span className="text-xs text-blue-600 font-medium uppercase tracking-wide">Total Quantity</span>
                <div className="text-xl font-bold text-gray-900">{totalQuantity} <span className="text-sm font-normal text-gray-500">units</span></div>
            </div>
            <div className="h-8 w-px bg-blue-200 hidden md:block"></div>
            <div>
                <span className="text-xs text-blue-600 font-medium uppercase tracking-wide">Total Value</span>
                <div className="text-xl font-bold text-gray-900">₹{totalValue.toLocaleString()}</div>
            </div>
        </div>
    );
}
