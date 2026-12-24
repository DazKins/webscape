package component

import (
	"fmt"
	"weak"
	"webscape/server/game/model"
	"webscape/server/util"
)

const ComponentIdBank = ComponentId("bank")
const ComponentIdBanker = ComponentId("banker")
const ComponentIdBanking = ComponentId("banking")

// CBank belongs to the character; bankers only grant access to it.
type CBank struct {
	storage CInventory
	// Only a live replication baseline or outgoing message should keep the
	// expanded item JSON alive, especially for players retained offline.
	snapshot weak.Pointer[bankSnapshot]
}

type bankSnapshot struct {
	wire  util.JObject
	items []model.Item
}

func NewCBank() *CBank            { return &CBank{storage: *NewCInventory()} }
func (*CBank) GetId() ComponentId { return ComponentIdBank }

// Serialize returns a read-only snapshot. GetItem and GetAllItems expose live
// pointers, so even an unchanged storage slice needs a value check.
func (c *CBank) Serialize() util.Json {
	items := c.storage.items
	previous := c.snapshot.Value()
	prefix := 0
	if previous != nil {
		for prefix < min(len(items), len(previous.items)) && sameBankItem(items[prefix], &previous.items[prefix]) {
			prefix++
		}
		if prefix == len(items) && prefix == len(previous.items) {
			return &previous.wire
		}
	}

	// Deposits append, and withdrawals often leave a long prefix intact.
	// Share immutable values without modifying an earlier message or baseline.
	next := &bankSnapshot{items: make([]model.Item, len(items))}
	wire := make(util.JArray, len(items))
	if prefix > 0 {
		copy(next.items, previous.items[:prefix])
		copy(wire, previous.wire["items"].(util.JArray)[:prefix])
	}
	for i := prefix; i < len(items); i++ {
		next.items[i] = *items[i].Clone()
		wire[i] = SerializeItem(items[i])
	}
	next.wire = util.JObject{"items": wire}
	c.snapshot = weak.Make(next)
	return &next.wire
}

func sameBankItem(a, b *model.Item) bool {
	if a.Id != b.Id || a.DefinitionID != b.DefinitionID || a.Quantity != b.Quantity {
		return false
	}
	x, y := a.Properties, b.Properties
	if x == nil || y == nil {
		return x == y
	}
	if x.CustomName != y.CustomName {
		return false
	}
	left, right := x.CombatStats, y.CombatStats
	return left == right || (left != nil && right != nil && *left == *right)
}

func (c *CBank) GetItem(id model.ItemId) *model.Item { return c.storage.GetItem(id) }
func (c *CBank) GetAllItems() []*model.Item          { return c.storage.GetAllItems() }

// Transfer prepares both containers before committing either. Partial stacks
// receive a new identity; complete items retain their identity and properties.
func (c *CBank) Transfer(inventory *CInventory, deposit bool, id model.ItemId, quantity int) bool {
	backpack, bank := inventory.Clone(), c.storage.Clone()
	source, destination, capacity := bank, backpack, InventoryCapacity
	if deposit {
		source, destination, capacity = backpack, bank, 0
	}
	item := source.GetItem(id)
	if item == nil || quantity <= 0 || quantity > item.Quantity {
		return false
	}
	moved := item.Clone()
	moved.Quantity = quantity
	if quantity == item.Quantity {
		source.RemoveItem(id)
	} else {
		item.Quantity -= quantity
		moved.Id = model.NewItemId()
	}
	if !destination.addItem(moved, capacity) {
		return false
	}
	*inventory, c.storage = *backpack, *bank
	return true
}

type CBanker struct{}

func (*CBanker) GetId() ComponentId   { return ComponentIdBanker }
func (*CBanker) Serialize() util.Json { return util.JObject{} }
func ParseBanker(raw any) (*CBanker, error) {
	value, ok := raw.(map[string]any)
	if !ok || len(value) != 0 {
		return nil, fmt.Errorf("banker must be an empty object")
	}
	return &CBanker{}, nil
}

type CBanking struct{ TargetEntityId model.EntityId }

func (*CBanking) GetId() ComponentId                  { return ComponentIdBanking }
func (c *CBanking) GetTargetEntityId() model.EntityId { return c.TargetEntityId }
func (c *CBanking) Serialize() util.Json {
	return util.JObject{"targetEntityId": util.JString(c.TargetEntityId.String())}
}
func (*CBanking) transientSave() {}
