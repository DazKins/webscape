package component

import (
	"testing"
	"webscape/server/game/model"
	"webscape/server/util"
)

func TestSerializeItemIncludesHealingOnlyForPotions(t *testing.T) {
	potion := SerializeItem(model.NewItem("healthPotion")).(util.JObject)
	if potion["healAmount"] != util.JNumber(25) {
		t.Fatalf("potion healAmount = %v, want 25", potion["healAmount"])
	}
	if _, ok := SerializeItem(model.NewItem("bread")).(util.JObject)["healAmount"]; ok {
		t.Fatal("bread should not offer the drink action")
	}
}

func TestSerializeItemIncludesEquipmentRenderModel(t *testing.T) {
	serialized, ok := SerializeItem(model.NewItem("leatherHelmet")).(util.JObject)
	if !ok {
		t.Fatal("serialized equipment item is not an object")
	}

	renderModel, ok := serialized["renderModel"]
	if !ok {
		t.Fatal("serialized equipment item does not include renderModel")
	}
	if !util.JsonEqual(renderModel, util.JString("leatherHelmet")) {
		t.Fatalf("renderModel = %v, want leatherHelmet", renderModel)
	}
}

func TestSerializeItemResolvesDefinitionModel(t *testing.T) {
	serialized, ok := SerializeItem(model.NewItem("bread")).(util.JObject)
	if !ok {
		t.Fatal("serialized item is not an object")
	}

	if serialized["renderModel"] != util.JString("bread") || serialized["definitionId"] != util.JString("bread") {
		t.Fatal("serialized item is missing definition identity or model")
	}
}

func TestSerializeFishingRodIdentityWithoutCombatStats(t *testing.T) {
	serialized := SerializeItem(model.NewItem("fishingRod")).(util.JObject)
	if !util.JsonEqual(serialized["name"], util.JString("Fishing Rod")) ||
		!util.JsonEqual(serialized["type"], util.JString("fishingRod")) ||
		!util.JsonEqual(serialized["renderModel"], util.JString("fishingRod")) ||
		!util.JsonEqual(serialized["equipmentSlot"], util.JString("weapon")) {
		t.Fatalf("serialized fishing rod = %#v", serialized)
	}
	if _, ok := serialized["combatStats"]; ok {
		t.Fatal("serialized fishing rod includes combat bonuses")
	}
}

func TestSerializeMagicStaffCombatProfile(t *testing.T) {
	serialized := SerializeItem(model.NewItem("magicStaff")).(util.JObject)
	stats := serialized["combatStats"].(util.JObject)
	if stats["attackMethod"] != util.JString("magic") ||
		stats["windUpTicks"] != util.JNumber(2) ||
		stats["travelTicks"] != util.JNumber(1) ||
		stats["projectileType"] != util.JString("magicBolt") ||
		stats["range"] != util.JNumber(4) {
		t.Fatalf("serialized magic staff combat stats = %#v", stats)
	}
}

func TestSerializeWoodenBowCombatProfile(t *testing.T) {
	serialized := SerializeItem(model.NewItem("woodenBow")).(util.JObject)
	stats := serialized["combatStats"].(util.JObject)
	if stats["attackMethod"] != util.JString("ranged") ||
		stats["windUpTicks"] != util.JNumber(2) ||
		stats["travelTicks"] != util.JNumber(1) ||
		stats["projectileType"] != util.JString("arrow") ||
		stats["range"] != util.JNumber(3) {
		t.Fatalf("serialized wooden bow combat stats = %#v", stats)
	}
}

func TestSerializeExistingWeaponDefaultsToMeleeProfile(t *testing.T) {
	serialized := SerializeItem(model.NewItem("ironSword")).(util.JObject)
	stats := serialized["combatStats"].(util.JObject)
	if stats["attackMethod"] != util.JString("melee") ||
		stats["windUpTicks"] != util.JNumber(0) ||
		stats["travelTicks"] != util.JNumber(0) {
		t.Fatalf("serialized sword combat profile = %#v", stats)
	}
}
