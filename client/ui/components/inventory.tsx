import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./inventory.module.css";
import { Glyph } from "./glyph";
import ContextMenu from "./contextMenu";
import panelStyles from "./uiPanel.module.css";
import Game from "../../game/game";
import { InventoryUpdateEvent, InventoryUpdateEventName } from "../../events/inventory";
import { PlayerVitalsUpdateEventName } from "../../events/playerVitals";

type Props = {
  game: Game;
};

export type InventoryItem = {
  slot?: number;
  quantity: number;
  stackable: boolean;
  id: string;
  definitionId: string;
  hasProperties: boolean;
  name: string;
  type: string;
  renderModel?: string;
  equipmentSlot?: string;
  healAmount?: number;
  combatStats?: {
    minDamage: number;
    maxDamage: number;
    accuracyBonus: number;
    armorBonus: number;
    critBonus: number;
    range: number;
    attackSpeedTicks: number;
    attackMethod: string;
    windUpTicks: number;
    travelTicks: number;
    projectileType: string;
  };
};

const icons = import.meta.glob<string>("../art/items/*.webp", { eager: true, import: "default" });

export function getItemIconSrc(item: Pick<InventoryItem, "definitionId" | "renderModel">): string {
  return icons[`../art/items/${item.renderModel}.webp`]
    ?? icons[`../art/items/${item.definitionId}.webp`]
    ?? icons["../art/items/unknownItem.webp"];
}

const compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function ItemQuantity({ item }: { item: InventoryItem }) {
  if (!item.stackable) return null;
  return (
    <span className={styles.quantity}>
      {item.quantity >= 10000 ? compactNumber.format(item.quantity) : item.quantity.toLocaleString()}
    </span>
  );
}

function ItemSummary({ item, hint }: { item: InventoryItem; hint?: string }) {
  const stats = item.combatStats;
  return (
    <div className={styles.summary}>
      <img src={getItemIconSrc(item)} alt="" />
      <div>
        {item.name}
        {item.healAmount && <small>Restores up to {item.healAmount} HP</small>}
        {hint && <small>{hint}</small>}
        {item.stackable && <small>Quantity {item.quantity.toLocaleString()}</small>}
        {stats && stats.maxDamage > 0 && <small>Damage {stats.minDamage}–{stats.maxDamage}</small>}
        {stats && stats.armorBonus > 0 && <small>Armor +{stats.armorBonus}</small>}
      </div>
    </div>
  );
}

export function Gold({ amount }: { amount: number }) {
  return (
    <span className={styles.gold}>
      <img src={getItemIconSrc({ definitionId: "gold" })} alt="Gold" />
      {amount.toLocaleString()}
    </span>
  );
}

export function getItemTitle(item: InventoryItem): string {
  return `${item.name}${item.stackable ? ` × ${item.quantity}` : ""} (${item.type})${
    item.equipmentSlot ? ` - Equipable: ${item.equipmentSlot}` : ""
  }${
    item.combatStats
      ? ` - Dmg ${item.combatStats.minDamage}-${item.combatStats.maxDamage}, Acc ${item.combatStats.accuracyBonus}, Armor ${item.combatStats.armorBonus}`
      : ""
  }`;
}

function useInventoryState(props: Props) {
  const [grid, setGrid] = useState({ width: 4, height: 5 });
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [equippedSlots, setEquippedSlots] = useState<Record<string, InventoryItem | null>>({});

  const updateInventory = () => {
    const myEntity = props.game.getMyEntity();
    if (!myEntity) {
      setItems([]);
      setEquippedSlots({});
      return;
    }

    const inventoryComponent = myEntity.getComponent("inventory");
    if (!inventoryComponent || !inventoryComponent.items) {
      setItems([]);
      setEquippedSlots({});
      return;
    }

    setItems(props.game.projectInventoryItems(inventoryComponent.items as InventoryItem[], inventoryComponent.width * inventoryComponent.height));
    setGrid({ width: inventoryComponent.width, height: inventoryComponent.height });

    const equippedComponent = myEntity.getComponent("equipped");
    if (equippedComponent && equippedComponent.slots) {
      setEquippedSlots(equippedComponent.slots);
    } else {
      setEquippedSlots({});
    }
  };

  useLayoutEffect(() => {
    // Update inventory initially
    updateInventory();

    // Listen for inventory update events
    const handler = (_event: InventoryUpdateEvent) => {
      updateInventory();
    };

    props.game.addEventListener(InventoryUpdateEventName, handler as EventListener);
    return () => {
      props.game.removeEventListener(InventoryUpdateEventName, handler as EventListener);
    };
  }, [props.game]);

  return { items, equippedSlots, grid };
}

export function InventoryBackpackContent(props: Props) {
  const { items, grid } = useInventoryState(props);
  const [missingHealth, setMissingHealth] = useState(0);
  useEffect(() => {
    const update = () => {
      const health = props.game.getMyEntity()?.getComponent("health");
      setMissingHealth(health?.currentHealth > 0 ? health.maxHealth - health.currentHealth : 0);
    };
    update();
    props.game.addEventListener(PlayerVitalsUpdateEventName, update);
    return () => props.game.removeEventListener(PlayerVitalsUpdateEventName, update);
  }, [props.game]);

  const slotCount = grid.width * grid.height;
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const touchGesture = useRef<{ pointerId: number; itemId: string; startX: number; startY: number; x: number; y: number; dragging: boolean } | null>(null);
  const [touchPreview, setTouchPreview] = useState<{ item: InventoryItem; x: number; y: number } | null>(null);
  const slotAtPoint = (x: number, y: number): number | null => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-inventory-slot]");
    return element && gridRef.current?.contains(element) ? Number(element.dataset.inventorySlot) : null;
  };
  const clearTouchDrag = () => {
    touchGesture.current = null;
    setTouchPreview(null);
    setDraggedItemId(null);
    setDropSlot(null);
  };
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const moveTo = (slot: number) => {
    const id = draggedItemId;
    if (id) props.game.handleInventoryMove(id, slot);
    setDraggedItemId(null);
    setDropSlot(null);
  };
  const slotHandlers = (slot: number) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!draggedItemId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropSlot(slot);
    },
    onDragLeave: () => setDropSlot(null),
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      moveTo(slot);
    },
  });
  const [menu, setMenu] = useState<{ itemId: string; x: number; y: number } | null>(null);
  const [tooltip, setTooltip] = useState<{ itemId: string; button: HTMLButtonElement } | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipItem = items.find((item) => item.id === tooltip?.itemId);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const selectedItem = items.find((item) => item.id === menu?.itemId);

  // Scroll short panels while dragging near their edges, including a held finger.
  const touchDragging = touchPreview !== null;
  useEffect(() => {
    if (!touchDragging) return;
    let frame: number;
    let previousTime = performance.now();
    const scroll = (time: number) => {
      const gesture = touchGesture.current;
      const gridElement = gridRef.current;
      if (!gesture || !gridElement) return;
      const bounds = gridElement.getBoundingClientRect();
      const elapsed = Math.min(time - previousTime, 50);
      previousTime = time;
      if (gesture.x >= bounds.left && gesture.x <= bounds.right && gesture.y >= bounds.top - 24 && gesture.y <= bounds.bottom + 24) {
        const direction = gesture.y < bounds.top + 24 ? -1 : gesture.y > bounds.bottom - 24 ? 1 : 0;
        gridElement.scrollTop += direction * elapsed * 0.3;
      }
      setDropSlot(slotAtPoint(gesture.x, gesture.y));
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [touchDragging]);

  const openMenu = (itemId: string, button: HTMLButtonElement, x: number, y: number) => {
    setTooltip(null);
    triggerRef.current = button;
    setMenu({ itemId, x, y });
  };

  useLayoutEffect(() => {
    const element = tooltipRef.current;
    if (!tooltip || !tooltipItem || !element) return;
    const anchor = tooltip.button.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    const top = anchor.top - bounds.height - 8;
    element.style.left = `${Math.max(8, Math.min(anchor.left + (anchor.width - bounds.width) / 2, window.innerWidth - bounds.width - 8))}px`;
    element.style.top = `${Math.max(8, Math.min(top >= 8 ? top : anchor.bottom + 8, window.innerHeight - bounds.height - 8))}px`;
  }, [tooltip, tooltipItem, missingHealth]);

  useEffect(() => {
    if (!tooltip) return;
    if (!tooltipItem) {
      setTooltip(null);
      return;
    }
    const close = () => setTooltip(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [tooltip, tooltipItem]);

  const gold = items.find(item => item.definitionId === "gold")?.quantity ?? 0;
  const backpackSlots = Array.from({ length: slotCount }, (_, index) => ({
    index,
    item: items.find((item) => item.slot === index),
  }));

  return (
    <div className={`${panelStyles.panelContent} ${styles.content}`}>
      <div ref={gridRef} className={styles.itemsGrid}
        style={{ "--columns": grid.width, "--rows": grid.height } as React.CSSProperties}
      >
        {backpackSlots.map(({ index, item }) =>
          item ? (
            <button
              type="button"
              key={item.id}
              {...slotHandlers(index)}
              data-inventory-slot={index}
              draggable
              onDragStart={(event) => {
                if (touchGesture.current) { event.preventDefault(); return; }
                event.dataTransfer.setData("text/plain", item.id);
                event.dataTransfer.effectAllowed = "move";
                setDraggedItemId(item.id);
                setTooltip(null);
                setMenu(null);
              }}
              onDragEnd={() => { setDraggedItemId(null); setDropSlot(null); }}
              data-drop-target={dropSlot === index}
              data-moving={draggedItemId === item.id}
              className={`${styles.item} ${item.equipmentSlot ? styles.equipable : ""}`}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch" && !menu && !draggedItemId) {
                  setTooltip({ itemId: item.id, button: event.currentTarget });
                }
              }}
              onPointerLeave={() => setTooltip(null)}
              onFocus={(event) => {
                if (!menu && event.currentTarget.matches(":focus-visible")) {
                  setTooltip({ itemId: item.id, button: event.currentTarget });
                }
              }}
              onBlur={() => setTooltip(null)}
              aria-label={item.stackable ? `${item.name}, ${item.quantity}` : item.name}
              aria-haspopup="menu"
              aria-expanded={menu?.itemId === item.id}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!touchGesture.current) openMenu(item.id, event.currentTarget, event.clientX, event.clientY);
              }}
              onClick={(event) => {
                // Touch opens on release so it can distinguish a tap from a drag.
                if (event.detail && (event.nativeEvent as PointerEvent).pointerType !== "mouse") return;
                if (event.detail && item.healAmount && missingHealth > 0) {
                  props.game.handleDrinkItem(item.id);
                  return;
                }
                const bounds = event.currentTarget.getBoundingClientRect();
                openMenu(item.id, event.currentTarget, bounds.left, bounds.bottom);
              }}
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" || !event.isPrimary || event.button !== 0) return;
                touchGesture.current = { pointerId: event.pointerId, itemId: item.id,
                  startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, dragging: false };
                event.currentTarget.setPointerCapture(event.pointerId);
                setTooltip(null);
                setMenu(null);
              }}
              onPointerMove={(event) => {
                const gesture = touchGesture.current;
                if (!gesture || gesture.pointerId !== event.pointerId) return;
                gesture.x = event.clientX;
                gesture.y = event.clientY;
                if (!gesture.dragging && Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) < 6) return;
                gesture.dragging = true;
                setDraggedItemId(gesture.itemId);
                setTouchPreview({ item, x: gesture.x, y: gesture.y });
                setDropSlot(slotAtPoint(gesture.x, gesture.y));
              }}
              onPointerUp={(event) => {
                const gesture = touchGesture.current;
                if (!gesture || gesture.pointerId !== event.pointerId) return;
                if (gesture.dragging) {
                  const slot = slotAtPoint(event.clientX, event.clientY);
                  if (slot !== null) props.game.handleInventoryMove(gesture.itemId, slot);
                } else {
                  openMenu(item.id, event.currentTarget, event.clientX, event.clientY);
                }
                clearTouchDrag();
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
              }}
              onPointerCancel={clearTouchDrag}
              onLostPointerCapture={() => { if (touchGesture.current) clearTouchDrag(); }}
            >
              <img
                className={styles.itemImage}
                src={getItemIconSrc(item)}
                alt={item.name}
                draggable={false}
              />
              <ItemQuantity item={item} />
            </button>
          ) : (
            <div
              {...slotHandlers(index)}
              data-inventory-slot={index}
              data-drop-target={dropSlot === index}
              key={`empty-${index}`}
              className={`${styles.item} ${styles.emptySlot}`}
              aria-label={`Empty inventory slot ${index + 1}`}
            />
          )
        )}
      </div>
      <div className={styles.capacity}>
        <span><Glyph name="inventory" size={16} />{items.length} / {slotCount}</span>
        <Gold amount={gold} />
      </div>
      {touchPreview && createPortal(
        <img className={styles.touchDragPreview} src={getItemIconSrc(touchPreview.item)} alt="" aria-hidden="true"
          style={{ left: touchPreview.x, top: touchPreview.y }} />,
        document.getElementById("uiLayerRoot")!,
      )}
      {tooltip && tooltipItem && !menu && createPortal(
        <div ref={tooltipRef} className={styles.itemTooltip} role="tooltip">
          <ItemSummary item={tooltipItem} hint={tooltipItem.healAmount
            ? (missingHealth > 0 ? "Click to drink" : "Health is full")
            : undefined} />
        </div>,
        document.getElementById("uiLayerRoot")!,
      )}
      {menu && selectedItem && (
        <ContextMenu
          game={props.game}
          name={selectedItem.name}
          heading={<ItemSummary item={selectedItem} />}
          x={menu.x}
          y={menu.y}
          trigger={triggerRef.current}
          onClose={() => setMenu(null)}
          actions={[
            ...(selectedItem.healAmount ? [{
              label: "Drink",
              detail: missingHealth > 0 ? `+${Math.min(selectedItem.healAmount, missingHealth)} HP` : "full health",
              disabled: missingHealth <= 0,
              onSelect: () => props.game.handleDrinkItem(selectedItem.id),
            }] : []),
            ...(selectedItem.equipmentSlot ? [{
              label: "Equip",
              onSelect: () => props.game.handleEquipItem(selectedItem.id),
            }] : []),
            {
              label: selectedItem.stackable ? `Drop all (${selectedItem.quantity})` : "Drop",
              onSelect: () => props.game.handleDropItem(selectedItem.id),
            },
          ]}
        />
      )}
    </div>
  );
}

const equipmentSlots = {
  head: "leatherHelmet", chest: "chainmailChestplate", legs: "ironLeggings",
  feet: "leatherBoots", weapon: "ironSword", offhand: "woodenShield",
};

export function EquipmentContent(props: Props) {
  const { equippedSlots } = useInventoryState(props);
  return (
    <div className={`${panelStyles.panelContent} ${styles.equippedList}`}>
      {Object.entries(equipmentSlots).map(([slot, model]) => {
        const item = equippedSlots[slot];
        return (
          <div key={slot} className={styles.equippedItem}>
            <img className={styles.equippedImage} data-empty={!item}
              src={getItemIconSrc(item ?? { definitionId: model })} alt=""
              title={item ? getItemTitle(item) : undefined} draggable={false} />
            <div className={styles.equippedSlot}>
              <span>{slot}</span>
              {item && <strong>{item.name}</strong>}
            </div>
            {item ? (
              <button type="button" className={panelStyles.iconButton} title="Unequip"
                aria-label={`Unequip ${item.name}`} onClick={() => props.game.handleUnequipSlot(slot)}>
                <Glyph name="close" size={16} />
              </button>
            ) : <span className={styles.emptyMessage}>Empty</span>}
          </div>
        );
      })}
    </div>
  );
}
