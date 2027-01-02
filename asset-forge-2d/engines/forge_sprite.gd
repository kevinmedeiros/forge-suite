## Asset Forge 2D in Godot 4: plays what the commands "figure" and "effect" make.
##
## Put the PNGs and the JSON in the project, add a node with this script and choose the JSON in "file".
## The position of the node is the ground between the feet.
##   hero.play("attack", "se")
##   hero.position += hero.ground_speed() * delta   # with this speed the feet do not slide
##   hero.hit.connect(func(point): ...)   # the frame where a blow lands or a spell leaves
## With layers.json the equipment changes while the game runs; the movement goes on:
##   hero.equip("iron")          # all the pieces of a set
##   hero.equip("chest_iron")    # one piece; what was in its place is returned, for the inventory
##   hero.equip("sword")         # an item
##   hero.unequip("chest")       # the body shows again
##   drop.texture = hero.icon("chest_iron")
##   hero.add_pieces("res://art/winter.json")   # pieces of the same character that were made later
class_name ForgeSprite
extends Node2D

signal hit(point: Vector2)
signal finished(animation: String)

@export_file("*.json") var file := "": set = open
@export var animation := ""
@export var direction := ""
## Only for layers.json: what the figure wears when the file opens: sets, pieces and items, for example ["iron", "sword"].
@export var wearing: Array[String] = []: set = _wear

var sheet := {}
var worn := {} ## the layer in each slot, for example {"chest": "chest_iron"}
var frame := 0
var _time := 0.0
var _textures := {} # the node keeps them: Godot frees a texture that nobody holds


func open(path: String) -> void:
	file = path
	worn.clear()
	_textures.clear()
	sheet = {}
	if path == "":
		return
	sheet = _read(path)
	if not sheet.has("animations"): # an effect is one movement without directions
		sheet = {"animations": {sheet.name: sheet}, "directions": [""]}
	if not sheet.animations.has(animation):
		animation = sheet.animations.keys()[0]
	if not direction in sheet.directions:
		direction = sheet.directions[0]
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR if sheet.get("smooth", false) else CanvasItem.TEXTURE_FILTER_NEAREST
	if sheet.has("layers"):
		equip("body")
		_wear(wearing)


func _wear(names: Array[String]) -> void:
	wearing = names
	if sheet.has("layers"):
		for name in names:
			equip(name)


## Start a movement. The same loop goes on when only the direction changes.
func play(what: String, to := direction) -> void:
	if not sheet.animations.has(what) or not to in sheet.directions:
		push_error("%s has no animation \"%s\" in the direction \"%s\"" % [file, what, to])
		return
	direction = to
	if what != animation or not sheet.animations[what].loop:
		animation = what
		frame = 0
		_time = 0.0
		_tell()
	queue_redraw()


## Says "hit" in the frame where a blow lands.
func _tell() -> void:
	var event: Variant = _own("event")
	if event != null and frame == int(event.frame):
		var p: Array = event.points[direction]
		hit.emit(to_global(Vector2(p[0], p[1])))


## Put on a set, a piece or an item. A set that has no helmet takes off the one of another set. Returns the pieces that came off.
func equip(what: String) -> Array[String]:
	var off: Array[String] = []
	var found := false
	var layers: Dictionary = sheet.get("layers", {})
	if layers.has("chest_" + what) and not layers.has("head_" + what) and layers.has("head_body"):
		off.append_array(_take("head"))
		worn["head"] = "head_body"
	for id: String in sheet.get("layers", {}):
		var layer: Dictionary = sheet.layers[id]
		if id != what and layer.piece != what:
			continue
		found = true
		if worn.get(layer.slot, "") != id:
			off.append_array(_take(layer.slot))
			worn[layer.slot] = id
	if not found and what != "body":
		push_error("%s has no piece \"%s\"" % [file, what])
	queue_redraw()
	return off


## Take off what is in a slot: head, chest, gloves, legs, boots, weapon, shield, hip, cape or hair. Returns its name, or "" when there was nothing.
func unequip(slot: String) -> String:
	var off := _take(slot)
	if sheet.get("layers", {}).has(slot + "_body"):
		worn[slot] = slot + "_body"
	queue_redraw()
	return off[0] if off else ""


func _take(slot: String) -> Array[String]:
	var off: Array[String] = []
	if worn.has(slot):
		var layer: Dictionary = sheet.layers[worn[slot]]
		if layer.piece != "body":
			off.append(worn[slot])
			for a: Dictionary in layer.animations.values(): # its textures are not needed any more
				for part: Dictionary in [a, a.get("over", {}), a.get("effects", {})]:
					for page: String in part.get("pages", [part.get("file", "")]):
						_textures.erase(layer.folder.path_join(page))
		worn.erase(slot)
	return off


## More pieces for the same character, from another layers.json with the same directions and movements.
func add_pieces(path: String) -> void:
	var more := _read(path)
	var fits: bool = more.directions == sheet.directions and more.animations.size() == sheet.animations.size()
	for key: String in ["height", "view", "smooth"]:
		fits = fits and more.get(key) == sheet.get(key)
	for name: String in sheet.animations:
		var a: Dictionary = more.animations.get(name, {})
		fits = fits and a.get("frames") == sheet.animations[name].frames and a.get("ms") == sheet.animations[name].ms
	if not fits:
		push_error("%s does not fit %s: make both from the same character file, with the same height, view, directions, animations and fps" % [path, file])
		return
	sheet.layers.merge(more.layers, true)
	queue_redraw()


## The picture of a piece alone, for a drop or the inventory.
func icon(id: String) -> Texture2D:
	var layer: Dictionary = sheet.layers[id]
	return _load(layer.folder.path_join(layer.icon))


## Pixels that the ground goes in a second in this movement and direction; zero when the figure stays in its place.
func ground_speed() -> Vector2:
	var move: Dictionary = sheet.get("animations", {}).get(animation, {}).get("move", {})
	return Vector2(move[direction][0], move[direction][1]) * scale if move.has(direction) else Vector2.ZERO


func _read(path: String) -> Dictionary:
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	for id: String in data.get("layers", {}):
		data.layers[id].folder = path.get_base_dir()
		for a: Dictionary in data.layers[id].animations.values():
			if a.has("effects"):
				a.effects.folder = path.get_base_dir()
	return data


## The name of the movement with these things in the hands: "walk@weapon+shield", "walk@weapon", "walk@shield" or "walk", the first that exists.
func _pose() -> String:
	var held := PackedStringArray()
	for slot: String in ["weapon", "shield"]:
		if worn.has(slot):
			held.append(sheet.layers[worn[slot]].get("stance", ""))
	for stance: String in ["+".join(held)] + Array(held):
		if sheet.animations.has(animation + "@" + stance):
			return animation + "@" + stance
	return animation


## The effects or the event of this movement: a weapon or a shield can bring its own.
func _own(what: String) -> Variant:
	var pose := _pose()
	for slot: String in worn:
		var a: Dictionary = sheet.layers[worn[slot]].animations.get(pose, {})
		if a.has(what):
			return a[what]
	return sheet.animations[pose].get(what)


func _process(delta: float) -> void:
	if sheet.is_empty():
		return
	var a: Dictionary = sheet.animations[animation]
	_time += delta * 1000.0
	while a.ms > 0 and _time >= a.ms:
		_time -= a.ms
		if frame + 1 >= a.frames and not a.loop:
			_time = -INF # it stays in the last frame
			finished.emit(animation)
			return
		frame = (frame + 1) % int(a.frames)
		queue_redraw()
		_tell()


func _draw() -> void:
	if sheet.is_empty():
		return
	var effects: Variant = _own("effects")
	if not sheet.has("order"):
		var a: Dictionary = sheet.animations[animation]
		_put(a, file.get_base_dir())
		if effects != null:
			_put(effects, file.get_base_dir())
		return
	var pose := _pose()
	for entry: String in sheet.order[direction]: # "cape" is behind the body, "cape+" is the part of it before the body
		var slot := entry.trim_suffix("+")
		if worn.has(slot):
			var layer: Dictionary = sheet.layers[worn[slot]]
			var a: Dictionary = layer.animations.get(pose, {})
			if entry != slot:
				a = a.get("over", {})
			if a.has("file"):
				_put(a, layer.folder)
	if effects != null:
		_put(effects, effects.get("folder", file.get_base_dir()))


func _put(a: Dictionary, folder: String) -> void:
	var turn: int = sheet.directions.find(direction)
	var turns := int(a.get("turns", sheet.directions.size())) # directions in each file
	var page := turn / turns
	var from := Rect2()
	var at := Vector2()
	if a.has("rects"): # no grid: each frame has its own place
		var r: Variant = a.rects[turn * a.rects.size() / sheet.directions.size() + frame]
		if r == null:
			return
		page = int(r[0])
		from = Rect2(r[1], r[2], r[3], r[4])
		at = Vector2(r[5], r[6])
	else:
		var cell := Vector2(a.cell[0], a.cell[1])
		from = Rect2(Vector2(frame % int(a.columns), turn % turns * int(a.lines) + frame / int(a.columns)) * cell, cell)
		at = -Vector2(a.anchor[0], a.anchor[1])
	var path := folder.path_join(a.pages[page] if a.has("pages") else a.file)
	if not _textures.has(path):
		_textures[path] = _load(path)
	draw_texture_rect_region(_textures[path], Rect2(at, from.size), from)


## From the project, or from a folder outside it (user://), for pieces that the game downloads.
func _load(path: String) -> Texture2D:
	return load(path) if ResourceLoader.exists(path) else ImageTexture.create_from_image(Image.load_from_file(path))
