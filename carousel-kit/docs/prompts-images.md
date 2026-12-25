# Écrire les `image_prompt`

Le style global (`brand.image_style`) est ajouté automatiquement :
« cinematic photo, moody, high contrast, dark shadows, realistic, no text, no letters, no watermark ».
Le `image_prompt` décrit donc **seulement la scène**, en anglais et en une phrase.

## Règles
- **La moitié haute de l'image compte le plus.** Le bas est recouvert par le dégradé et le texte.
  Le sujet principal doit donc se trouver dans la moitié haute ou au centre.
- La scène illustre **l'idée de la slide** (une métaphore visuelle), pas son texte.
- Dans un même carousel, garder une cohérence de lumière (par exemple aube et bleu-orange, ou salle sombre et lumière unique).
- Personnes : de dos, en silhouette ou anonymes. Aucune célébrité, aucun logo, aucune marque.
- Éviter les mains en gros plan et les écrans avec du texte, car l'IA les déforme souvent.

## Exemples testés (résultat validé)
| Idée | Prompt |
|---|---|
| Effort, départ | lone athlete running up long concrete stairs at dawn in a city, seen from behind, blue and orange light, fog |
| Durée, constance | close-up of a paper wall calendar with many days crossed out in black marker, dark desk lighting, shallow depth of field, no readable text |
| Commencer petit | pair of running shoes placed by a door at 5am, dim blue light through window, minimalist |
| Résilience | boxer wrapping hands in a dark gym, single overhead light, sweat, determination |
| Réussite, conclusion | mountain summit at sunrise with a hiker silhouette arms raised, golden light, dramatic clouds |

## Autres décors qui fonctionnent bien
Une piste d'athlétisme sous la pluie la nuit · un bureau à 5 h avec une lampe et un carnet · un sac de frappe
dans un garage · un coureur seul sur un pont dans le brouillard · un échiquier en clair-obscur ·
une haltère au sol sous une lumière rasante · une route droite dans le désert à l'aube · un réveil
à 5:00 dans une chambre sombre (« no readable text » pour éviter les chiffres déformés).
