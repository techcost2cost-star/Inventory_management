"use client";
import Link from "next/link";
import { useAuth } from "../context/AuthContext";
import { auth } from "../../firebase/firebaseConfig";
import { signOut } from "firebase/auth";
import { useRouter, usePathname } from "next/navigation";

export default function Navbar() {
    const { user, role } = useAuth();
    const router = useRouter();
    const pathname = usePathname();

    const handleLogout = async () => {
        try {
            await signOut(auth);
            router.push("/login");
        } catch (error) {
            console.error("Error signing out:", error);
        }
    };

    if (!user) return null;

    return (
        <nav className="bg-white shadow-md">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex justify-between h-16">
                    <div className="flex">
                        <div className="flex-shrink-0 flex items-center">
                            <Link href="/dashboard" className="text-xl font-bold text-blue-600">
                                Inventory App
                            </Link>
                        </div>
                        <div className="hidden md:flex md:items-center md:ml-6 space-x-4">
                            <Link href="/dashboard" className={`px-3 py-2 rounded-md text-sm font-medium ${pathname === '/dashboard' ? 'text-blue-600' : 'text-gray-600 hover:text-blue-600'}`}>
                                Dashboard
                            </Link>
                            <Link href="/stocks" className={`px-3 py-2 rounded-md text-sm font-medium ${pathname === '/stocks' ? 'text-blue-600' : 'text-gray-600 hover:text-blue-600'}`}>
                                Stocks
                            </Link>
                            <Link href="/godowns" className={`px-3 py-2 rounded-md text-sm font-medium ${pathname === '/godowns' ? 'text-blue-600' : 'text-gray-600 hover:text-blue-600'}`}>
                                Godowns
                            </Link>
                        </div>
                    </div>
                    <div className="flex items-center">
                        <div className="hidden md:flex md:flex-col md:items-end md:mr-4">
                            <span className="text-sm font-medium text-gray-900">{user.email}</span>
                            <span className="text-xs text-gray-500 capitalize">{role}</span>
                        </div>
                        <button
                            onClick={handleLogout}
                            className="bg-red-600 text-white px-3 py-2 rounded-md text-sm font-medium hover:bg-red-700 transition"
                        >
                            Logout
                        </button>
                    </div>
                </div>
            </div>
            {/* Mobile menu (simple version) */}
            <div className="sm:hidden border-t border-gray-200">
                <div className="flex justify-around py-2">
                    <Link href="/dashboard" className={`px-3 py-2 text-sm font-medium ${pathname === '/dashboard' ? 'text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>Dashboard</Link>
                    <Link href="/stocks" className={`px-3 py-2 text-sm font-medium ${pathname === '/stocks' ? 'text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>Stocks</Link>
                    <Link href="/transactions" className={`px-3 py-2 text-sm font-medium ${pathname === '/transactions' ? 'text-blue-600' : 'text-gray-600 hover:text-gray-900'}`}>Transactions</Link>
                </div>
            </div>
        </nav>
    );
}
