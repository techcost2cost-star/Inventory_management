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

                // Reference to Aggregates
                const aggRef = doc(db, "metrics", "aggregate");
                const aggDoc = await transaction.get(aggRef);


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

                // Update Aggregates
                if (aggDoc.exists()) {
                    const aggData = aggDoc.data();
                    let newTotalItems = aggData.totalItems || 0;
                    let newTotalQty = aggData.totalQuantity || 0;
                    let newTotalVal = aggData.totalValue || 0;

                    if (!itemDoc.exists()) {
                        newTotalItems += 1;
                    }

                    newTotalQty += item.quantity;
                    newTotalVal += (item.quantity * (item.price || 0));

                    transaction.update(aggRef, {
                        totalItems: newTotalItems,
                        totalQuantity: newTotalQty,
                        totalValue: newTotalVal
                    });
                }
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

                // Reference to Aggregates
                const aggRef = doc(db, "metrics", "aggregate");
                const aggDoc = await transaction.get(aggRef);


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

                // Update Aggregates
                if (aggDoc.exists()) {
                    const aggData = aggDoc.data();
                    const currentVal = aggData.totalValue || 0;
                    const currentQty = aggData.totalQuantity || 0;

                    transaction.update(aggRef, {
                        totalQuantity: currentQty - quantity,
                        // Remove value proportional to the items removed. 
                        // Note: We use the CURRENT item price for value deduction or the passed price? 
                        // Typically stock value is based on current stored price.
                        totalValue: currentVal - (quantity * currentData.price)
                    });
                }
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

                // Reference to Aggregates
                const aggRef = doc(db, "metrics", "aggregate");
                const aggDoc = await transaction.get(aggRef);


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

                // Update Aggregates
                // Transfer only affects 'totalItems' if a new item entry is created in destination
                // Total Quantity and Total Value generally remain same (assuming price doesn't change on transfer)
                if (aggDoc.exists() && !destItemDoc.exists()) {
                    transaction.update(aggRef, {
                        totalItems: (aggDoc.data().totalItems || 0) + 1
                    });
                }
            });
            return true;
        } catch (e) {
            console.error("Transfer failed: ", e);
            throw e;
        }
    },

    // Update Item Details
    updateItem: async (godownId: string, sku: string, updates: Partial<Item>, userId: string, userEmail: string, reason: string = "Item Details Updated") => {
        try {
            await runTransaction(db, async (transaction) => {
                const itemRef = doc(db, `godowns/${godownId}/items`, sku);
                const itemDoc = await transaction.get(itemRef);

                // Reference to Aggregates
                const aggRef = doc(db, "metrics", "aggregate");
                const aggDoc = await transaction.get(aggRef);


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

                    // Update Aggregates
                    if (aggDoc.exists()) {
                        const aggData = aggDoc.data();
                        const oldQty = itemDoc.data().quantity;
                        const oldPrice = itemDoc.data().price;

                        const newQty = updates.quantity !== undefined ? updates.quantity : oldQty;
                        const newPrice = updates.price !== undefined ? updates.price : oldPrice;

                        const oldValue = oldQty * oldPrice;
                        const newValue = newQty * newPrice;

                        transaction.update(aggRef, {
                            totalQuantity: (aggData.totalQuantity || 0) - oldQty + newQty,
                            totalValue: (aggData.totalValue || 0) - oldValue + newValue
                        });
                    }
                }
            });
            return true;
        } catch (e) {
            console.error("Update failed: ", e);
            throw e;
        }
    },

    // Delete Item
    deleteItem: async (godownId: string, sku: string, userId: string, userEmail: string, reason: string = "Item Deleted") => {
        try {
            await runTransaction(db, async (transaction) => {
                const itemRef = doc(db, `godowns/${godownId}/items`, sku);
                const itemDoc = await transaction.get(itemRef);

                // Reference to Aggregates
                const aggRef = doc(db, "metrics", "aggregate");
                const aggDoc = await transaction.get(aggRef);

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

                    // Update Aggregates
                    if (aggDoc.exists()) {
                        const aggData = aggDoc.data();
                        transaction.update(aggRef, {
                            totalItems: (aggData.totalItems || 0) - 1,
                            totalQuantity: (aggData.totalQuantity || 0) - itemData.quantity,
                            totalValue: (aggData.totalValue || 0) - (itemData.quantity * itemData.price)
                        });
                    }
                }
            });
            return true;
        } catch (e) {
            console.error("Delete failed: ", e);
            throw e;
        }
    }
}
