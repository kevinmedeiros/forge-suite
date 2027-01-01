## Asset Forge 2D in Godot 4: plays what the commands "figure" and "effect" make.
##
## Put the PNGs and the JSON in the project, add a node with this script and choose the JSON in "file".
## The position of the node is the ground between the feet.
##   hero.play("attack", "se")
##   hero.position += hero.ground_speed() * delta   # with this speed the feet do not slide
##   hero.hit.connect(func(point): ...)   # the frame where a blow lands or a spell leaves
class_name ForgeSprite
extends Node2D

signal hit(point: Vector2)
signal finished(animation: String)

@export_file("*.json") var file := "": set = open
@export var animation := ""
@export var direction := ""
## Only for layers.json: one layer for each slot, for example ["head_body", "chest_iron", "item_sword"].
@export var layers: Array[String] = []

var sheet := {}
var frame := 0
var _time := 0.0
var _textures := {} # the node keeps them: Godot frees a texture that nobody holds


func open(path: String) -> void:
	file = path
	if path == "":
		return
	_textures.clear()
	sheet = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not sheet.has("animations"): # an effect is one movement without directions
		sheet = {"animations": {sheet.name: sheet}, "directions": [""]}
	if not sheet.animations.has(animation):
		animation = sheet.animations.keys()[0]
	if not direction in sheet.directions:
		direction = sheet.directions[0]
	texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST


## Start a movement. The same loop goes on when only the direction changes.
func play(what: String, to := direction) -> void:
	direction = to
	if what != animation or not sheet.animations[what].loop:
		animation = what
		frame = 0
		_time = 0.0
	queue_redraw()


## Pixels that the ground goes in a second in this movement and direction; zero when the figure stays in its place.
func ground_speed() -> Vector2:
	var move: Dictionary = sheet.get("animations", {}).get(animation, {}).get("move", {})
	return Vector2(move[direction][0], move[direction][1]) * scale if move.has(direction) else Vector2.ZERO


func _process(delta: float) -> void:
	if sheet.is_empty():
		return
	var a: Dictionary = sheet.animations[animation]
	_time += delta * 1000.0
	while _time >= a.ms:
		_time -= a.ms
		if frame + 1 >= a.frames and not a.loop:
			_time = -INF # it stays in the last frame
			finished.emit(animation)
			return
		frame = (frame + 1) % int(a.frames)
		queue_redraw()
		if a.has("event") and frame == int(a.event.frame):
			var p: Array = a.event.points[direction]
			hit.emit(to_global(Vector2(p[0], p[1])))


func _draw() -> void:
	if sheet.is_empty():
		return
	var a: Dictionary = sheet.animations[animation]
	var files := []
	if sheet.has("order"):
		for slot in sheet.order[direction]:
			for name in layers:
				if sheet.layers[name].slot == slot and sheet.layers[name].files.has(animation):
					files.append(sheet.layers[name].files[animation])
	else:
		files.append(a.file)
		if a.has("effects"):
			files.append(a.effects)
	var cell := Vector2(a.cell[0], a.cell[1])
	var row: int = sheet.directions.find(direction) * int(a.lines) + frame / int(a.columns)
	for name in files:
		if not _textures.has(name):
			_textures[name] = load(file.get_base_dir().path_join(name))
		draw_texture_rect_region(_textures[name], Rect2(-Vector2(a.anchor[0], a.anchor[1]), cell), Rect2(Vector2(frame % int(a.columns), row) * cell, cell))
