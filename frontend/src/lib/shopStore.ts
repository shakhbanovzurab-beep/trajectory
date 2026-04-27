import { create } from 'zustand'

interface ShopState {
  cartCount: number
  setCartCount: (n: number) => void
  cartOpen: boolean
  setCartOpen: (open: boolean) => void
}

export const useShopStore = create<ShopState>((set) => ({
  cartCount: 0,
  setCartCount: (n) => set({ cartCount: n }),
  cartOpen: false,
  setCartOpen: (open) => set({ cartOpen: open }),
}))
