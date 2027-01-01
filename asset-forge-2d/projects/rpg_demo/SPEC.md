# SPEC — RPG demo (Asset Forge 2D)

Direção de arte para os assets 2D desta demo. Todo agente (Claude Code ou Codex) deve seguir este arquivo.

## Estilo
- Fantasia aconchegante, pintado à mão / estilizado. UI detalhada em modo smooth; personagens e itens de HUD em pixel art.
- Luz sempre de cima/esquerda. Sombras mais frias, luzes mais quentes.
- Outline escuro consistente (#1a1410 / #14100c) em sprites e ícones.

## Paleta base
| Uso | Cores |
|---|---|
| Outline | #1a1410 |
| Madeira | #2a1a10 #4a2e1a #6e4526 #8f5e33 #b07a45 #cc9a60 #e2bc84 |
| Pergaminho | #3a2616 #6b4a2a #9c7444 #c49a62 #e0c08a #f1dcb0 #fbf1d8 |
| Pedra | #1e1f24 #33363d #4c5058 #676c75 #838993 #a3a8b0 #c6cad0 |
| Vida / Mana / Stamina / XP | #d03a36 / #3a70d0 / #52b040 / #c8a428 |
| Ouro (rebites, moedas) | #d8a83a / #e8b83a |

## Assets
| Script | Saída | Especificação |
|---|---|---|
| generate_ui_kit.js | out/ui/ | Painéis 9-slice 48px (borda 8) nos temas parchment, dark, stone, forest + margens em JSON; painéis 192×128; botões 112×36 em normal/hover/pressed/disabled; barras 180×20; slots 48×48; papel claro/escuro 220×160. |
| generate_potion_icons.js | out/icons/ | Poções 64px e 32px: mesma base, variação de líquido e formato (health, mana, stamina, poison, antidote, elixir). Itens: espada, escudo, gema, chave, pergaminho. |
| generate_wood_tile.js | out/tiles/ | Madeira 128px, 4 tábuas, seed 12, + versão pixel art 32px e madeira escura; pedra, tijolo, pedras de rua, grama, terra; cada uma com repetição 2×2 para conferir emenda. |
| generate_particles.js | out/particles/ | Folhas em linha: glow, spark (6), smoke (8), slash (6), ring (6), com JSON de quadros. |
| generate_sprites.js | out/sprites/ | Pixel art 16px: hero, guard (simétrico, em camadas), slime, coin, heart; outline; folha de personagens; animação bob do slime. |
| generate_characters.js | out/characters/ | Herói de 48px em 4 direções (parado, andando, ataque, dano, queda) com uma folha por peça de equipamento, mais character.json; prévias equipment.png (vestindo peça por peça) e bodies.png (a mesma armadura em quatro corpos). |

## Regras
- Gerar no Asset Forge 2D e importar PNG na engine; não desenhar UI procedural dentro da engine.
- Seeds fixas. Variações derivam do asset base aprovado.
