# Design

**Product.** A grandparent presses one button and tells their life aloud. The family gets the recording, the words and a book.
**Use.** A phone in the hand or a tablet on the living room table, in daylight, by someone who may see and hear less well. The family fills in details on a phone.
**Character.** Sturdy, warm, plainspoken.
**Bright spot.** The yellow button, and the yellow thread that moves with the voice.
**Signature.** The family's book, drawn from its short edge (`BookBlock`). Each conversation is one sewn section, as thick as the talk was long. A Hebrew book has its spine on the right.

## Two sides

- **Cloth** (`bg-cloth`): the grandparent's screens. Deep berry bookcloth, white text, one yellow button, one quiet link to the family area. Nothing below 24px; tablets get 1.3 times that.
- **Page** (`bg-page`): the family's screens. White, divided by hairlines and space. Cloth color only for the main action.

Tokens are in `src/index.css`. The strong-colors mode replaces them with black, white and yellow.

## Type

Suez One for the book's title and the few large lines on cloth. Noto Sans Hebrew for everything else. Both ship with the app, so no request goes to Google Fonts.

## Rules

- No cream paper, stock photos, card grids, icons as decoration, or looping animation. The thread moves only when somebody is heard.
- Movement: the thread, and the new section sliding into the book when a conversation ends. Both respect reduced motion.
- Buttons say the action in the infinitive: "להתחיל לדבר", "לשמור". Never technical words on cloth.
- Every control is at least 44px, 56px on cloth.
