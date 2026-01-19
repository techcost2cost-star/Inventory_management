import { db } from "../../firebase/firebaseConfig";
import {
    collection,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    runTransaction,
    addDoc,
    serverTimestamp
} from "firebase/firestore";

// Types
export interface Item {
    sku: string;
    name: string;
    quantity: number;
    category: string;
    price: number;
}

export interface TransactionRecord {
    type: 'IN' | 'OUT' | 'TRANSFER' | 'EDIT' | 'DELETE';
    sku: string;
    itemName: string;
    quantity: number;
    fromGodownId?: string;
    toGodownId?: string;
    reason: string;
    userId: string;
    userEmail: string;
    timestamp?: any;
    category?: string;
    price?: number;
}

export const inventoryService = {
    // Add item to a godown
    addItem: async (godownId: string, item: Item, userId: string, userEmail: string) => {
        try {
            await runTransaction(db, async (transaction) => {
                // Reference to the item in the godown
                const itemRef = doc(db, `godowns/${godownId}/items`, item.sku);
                const itemDoc = await transaction.get(itemRef);

                let newQuantity = item.quantity;
                if (itemDoc.exists()) {
                    const currentData = itemDoc.data();
                    newQuantity += currentData.quantity; // Add to existing quantity
                    transaction.update(itemRef, { quantity: newQuantity });
                } else {
                    transaction.set(itemRef, {
                        ...item,
                        nameLowerCase: item.name.toLowerCase(),
                        categoryLowerCase: item.category ? item.category.toLowerCase() : ""
                    });
                }

                // Log transaction
                const transactionRef = doc(collection(db, "transactions"));
                transaction.set(transactionRef, {
                    type: 'IN',
                    sku: item.sku,
                    itemName: item.name,
                    quantity: item.quantity,
                    toGodownId: godownId,
                    reason: 'Initial Stock / Purchase',
                    userId,
                    userEmail,
                    category: item.category,
                    price: item.price || 0, // Ensure price is logged
                    timestamp: serverTimestamp()
                });
            });
            return true;
        } catch (e) {
            console.error("Transaction failed: ", e);
            throw e;
        }
    },

    // Remove Stock (Outward)
    removeItem: async (godownId: string, sku: string, quantity: number, reason: string, userId: string, userEmail: string, price?: number) => {
        try {
            await runTransaction(db, async (transaction) => {
                const itemRef = doc(db, `godowns/${godownId}/items`, sku);
                const itemDoc = await transaction.get(itemRef);

                if (!itemDoc.exists()) {
                    throw "Item does not exist!";
                }

                const currentData = itemDoc.data() as Item;
                if (currentData.quantity < quantity) {
                    throw "Insufficient stock!";
                }

                const newQuantity = currentData.quantity - quantity;
                transaction.update(itemRef, { quantity: newQuantity });

                // Log transaction
                const transactionRef = doc(collection(db, "transactions"));
                transaction.set(transactionRef, {
                    type: 'OUT',
                    sku,
                    itemName: currentData.name,
                    quantity,
                    fromGodownId: godownId,
                    reason,
                    userId,
                    userEmail,
                    price: price || 0,
                    timestamp: serverTimestamp()
                });
            });
            return true;
        } catch (e) {
            console.error("Transaction failed: ", e);
            throw e;
        }
    },

    // Transfer Stock
    transferItem: async (fromGodownId: string, toGodownId: string, sku: string, quantity: number, reason: string, userId: string, userEmail: string) => {
        try {
            await runTransaction(db, async (transaction) => {
                // Source Item
                const sourceItemRef = doc(db, `godowns/${fromGodownId}/items`, sku);
                const sourceItemDoc = await transaction.get(sourceItemRef);

                if (!sourceItemDoc.exists()) throw "Source item does not exist!";

                const sourceData = sourceItemDoc.data() as Item;
                if (sourceData.quantity < quantity) throw "Insufficient stock in source godown!";

                // Destination Item
                const destItemRef = doc(db, `godowns/${toGodownId}/items`, sku);
                const destItemDoc = await transaction.get(destItemRef);

                // Deduct from source
                transaction.update(sourceItemRef, { quantity: sourceData.quantity - quantity });

                // Add to destination
                if (destItemDoc.exists()) {
                    const destData = destItemDoc.data() as Item;
                    transaction.update(destItemRef, { quantity: destData.quantity + quantity });
                } else {
                    // If item doesn't exist in dest, create it with same details but new quantity
                    transaction.set(destItemRef, {
                        ...sourceData,
                        quantity: quantity,
                        nameLowerCase: sourceData.name.toLowerCase(),
                        categoryLowerCase: sourceData.category ? sourceData.category.toLowerCase() : ""
                    });
                }

                // Log transaction
                const transactionRef = doc(collection(db, "transactions"));
                transaction.set(transactionRef, {
                    type: 'TRANSFER',
                    sku,
                    itemName: sourceData.name,
                    quantity,
                    fromGodownId,
                    toGodownId,
                    reason,
                    userId,
                    userEmail,
                    category: sourceData.category,
                    timestamp: serverTimestamp()
                });
            });
            return true;
        } catch (e) {
            console.error("Transfer failed: ", e);
            throw e;
        }
    },

    // Update Item Details
    // Update Item Details
    updateItem: async (godownId: string, sku: string, updates: Partial<Item>, userId: string, userEmail: string, reason: string = "Item Details Updated") => {
        try {
            await runTransaction(db, async (transaction) => {
                const itemRef = doc(db, `godowns/${godownId}/items`, sku);
                const itemDoc = await transaction.get(itemRef);

                if (itemDoc.exists()) {
                    const updatePayload: any = { ...updates };
                    if (updates.name) {
                        updatePayload.nameLowerCase = updates.name.toLowerCase();
                    }
                    if (updates.category) {
                        updatePayload.categoryLowerCase = updates.category.toLowerCase();
                    }
                    transaction.update(itemRef, updatePayload);

                    // Log transaction
                    const transactionRef = doc(collection(db, "transactions"));
                    transaction.set(transactionRef, {
                        type: 'EDIT',
                        sku,
                        itemName: updates.name || itemDoc.data().name,
                        quantity: updates.quantity !== undefined ? updates.quantity : itemDoc.data().quantity,
                        fromGodownId: godownId,
                        reason,
                        userId,
                        userEmail,
                        timestamp: serverTimestamp()
                    });
                }
            });
            return true;
        } catch (e) {
            console.error("Update failed: ", e);
            throw e;
        }
    },

    // Delete Item
    // Delete Item
    deleteItem: async (godownId: string, sku: string, userId: string, userEmail: string, reason: string = "Item Deleted") => {
        try {
            await runTransaction(db, async (transaction) => {
                const itemRef = doc(db, `godowns/${godownId}/items`, sku);
                const itemDoc = await transaction.get(itemRef);

                if (itemDoc.exists()) {
                    const itemData = itemDoc.data();
                    transaction.delete(itemRef);

                    // Log transaction
                    const transactionRef = doc(collection(db, "transactions"));
                    transaction.set(transactionRef, {
                        type: 'DELETE',
                        sku,
                        itemName: itemData.name,
                        quantity: itemData.quantity, // Log the quantity present at deletion time
                        fromGodownId: godownId,
                        reason,
                        userId,
                        userEmail,
                        timestamp: serverTimestamp()
                    });
                }
            });
            return true;
        } catch (e) {
            console.error("Delete failed: ", e);
            throw e;
        }
    }
}
