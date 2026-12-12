import { useEffect, useRef, useState } from "react";
import Game from "../../game/game";
import { ShopUpdateEventName, TradeResultEventName, type TradeResultEvent } from "../../events/shop";
import { Gold, getItemIconSrc, type InventoryItem } from "./inventory";
import ExchangePanel from "./exchangePanel";
import panelStyles from "./uiPanel.module.css";
import styles from "./shopPanel.module.css";

type Offer = { definitionId: string; buyPrice: number; sellPrice: number; item: Omit<InventoryItem, "id" | "quantity" | "hasProperties"> };
type ShopState = { targetId: string; name: string; offers: Offer[]; items: InventoryItem[] };

function readShop(game: Game): ShopState | null {
  const player = game.getMyEntity();
  const targetId = player?.getComponent("trading")?.targetEntityId;
  const shop = targetId ? game.getEntity(targetId)?.getComponent("shop") : null;
  if (!shop) return null;
  return { targetId, name: game.getEntityName(targetId, "Shop"), offers: shop.offers,
    items: player?.getComponent("inventory")?.items ?? [] };
}

function matchesOffer(item: InventoryItem, offer: Offer): boolean {
  return item.definitionId === offer.definitionId && !item.hasProperties;
}

export default function ShopPanel({ game }: { game: Game }) {
  const [shop, setShop] = useState(() => readShop(game));
  const [tab, setTab] = useState<"buy" | "sell">("buy");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const itemsRef = useRef<HTMLDivElement>(null);
  const targetId = shop?.targetId;

  useEffect(() => {
    if (itemsRef.current) itemsRef.current.scrollTop = 0;
  }, [tab, targetId]);

  useEffect(() => {
    const update = () => setShop(readShop(game));
    game.addEventListener(ShopUpdateEventName, update);
    return () => game.removeEventListener(ShopUpdateEventName, update);
  }, [game]);

  useEffect(() => {
    setPending(false);
    setFeedback("");
    setTab("buy");
    if (!targetId) { game.setPointerOverUi(false); return; }
    const previousFocus = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); game.handleTradeClose(targetId); }
    };
    const result = (event: Event) => {
      const payload = (event as TradeResultEvent).payload;
      if (payload.targetEntityId !== targetId) return;
      setPending(false);
      setFeedback(payload.text);
    };
    window.addEventListener("keydown", keydown);
    game.addEventListener(TradeResultEventName, result);
    return () => {
      window.removeEventListener("keydown", keydown);
      game.removeEventListener(TradeResultEventName, result);
      game.setPointerOverUi(false);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [game, targetId]);

  if (!shop) return null;
  const gold = shop.items.find((item) => item.definitionId === "gold")?.quantity ?? 0;
  const sellable = shop.items.flatMap((item) => {
    const offer = shop.offers.find((candidate) => matchesOffer(item, candidate));
    return offer ? [{ item, offer }] : [];
  });
  const trade = (action: "buy" | "sell", id: string) => {
    setPending(true);
    setFeedback("");
    game.handleTrade(shop.targetId, action, id);
  };
  const rows = tab === "buy"
    ? shop.offers.map((offer) => ({ item: offer.item, offer, id: offer.definitionId }))
    : sellable.map(({ item, offer }) => ({ item, offer, id: item.id }));

  return (
    <ExchangePanel game={game} kind="shop" title={shop.name} closeRef={closeRef}
      onClose={() => game.handleTradeClose(shop.targetId)}>
      <div className={styles.tabs} aria-label="Shop actions">
        {(["buy", "sell"] as const).map(action => (
          <button type="button" key={action} className={panelStyles.action} aria-pressed={tab === action}
            onClick={() => { setTab(action); setFeedback(""); }}>{action === "buy" ? "Buy" : "Sell"}</button>
        ))}
        <Gold amount={gold} />
      </div>
      <div ref={itemsRef} className={styles.items}>
        {rows.map(({ item, offer, id }) => {
          const price = tab === "buy" ? offer.buyPrice : offer.sellPrice;
          const canMerge = item.stackable && shop.items.some(existing => existing.definitionId === offer.definitionId && existing.stackable);
          const full = tab === "buy" && shop.items.length >= 20 && gold !== price && !canMerge;
          const disabled = pending || (tab === "buy" && (gold < price || full));
          return <div className={styles.row} key={id}>
            <img src={getItemIconSrc(item)} alt="" draggable={false} />
            <div className={styles.itemText}><strong>{item.name}</strong><span>{price} gold{full ? " · Backpack full" : tab === "buy" && gold < price ? " · Not enough gold" : ""}</span></div>
            <button className={panelStyles.primary} type="button" disabled={disabled} aria-label={`${tab === "buy" ? "Buy" : "Sell"} ${item.name} for ${price} gold`}
              title={full ? "Your backpack is full" : tab === "buy" && gold < price ? "Not enough gold" : undefined}
              onClick={() => trade(tab, id)}>{tab === "buy" ? "Buy" : "Sell"}</button>
          </div>;
        })}
        {rows.length === 0 && <p className={styles.empty}>No items this shop buys. Try gathering logs or catching fish.</p>}
      </div>
      <div className={styles.footer} role="status" aria-live="polite">{pending ? "Trading…" : feedback || `${shop.items.length}/20 backpack slots`}</div>
    </ExchangePanel>
  );
}
