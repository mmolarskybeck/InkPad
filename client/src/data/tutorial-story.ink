// Welcome to InkPad! This is a short story written in ink.
// Run it (⌘↩ on a Mac, Ctrl+Enter elsewhere) and play it in the preview.
// Then try the TRY edits below, and Run again after each one.
//
// Lines that start with // are comments. Players never see them.

// VAR creates a variable that the story remembers.
// TRY: change false to true. What's different at the gate?
VAR has_key = false
// TRY: change 2 to 0. Which choice disappears?
VAR coins = 2

// An arrow (->) sends the story somewhere: here, to the knot named station.
-> station

// A knot is a named section of the story. It starts with ===.
=== station ===
The last train has gone. A locked gate stands between you and the street.
-> platform

=== platform ===
// Curly braces print a variable's value.
You have {coins} coins in your pocket.

// Lines that start with * or + are choices.
// Text in [square brackets] shows on the choice only, not after it's picked.
// TRY: remove the brackets. Where does the choice text appear now?
* [Search the ticket booth]
    You find a brass key under the counter.
    // A line that starts with ~ changes a variable.
    ~ has_key = true
    -> platform

// A * choice disappears once it's picked. A + choice can be picked again.
// The condition in curly braces shows this choice only while you have coins.
+ {coins > 0} [Buy a coffee]
    ~ coins = coins - 1
    The machine clunks. The coffee is terrible, and you drink all of it.
    -> platform

+ [Walk to the gate]
    -> gate

=== gate ===
The gate rattles in the wind.
// Text after a condition and a colon appears only when the condition is true.
{has_key: The brass key is heavy in your pocket.}

// TRY: change {has_key} to {not has_key}.
+ {has_key} [Unlock the gate]
    The key turns, and the gate swings open.
    -> street
+ [Go back to the platform]
    -> platform

=== street ===
The baker across the street is already putting out the morning bread.
// A vertical bar splits text into "if true" and "otherwise".
{coins > 0: You spend your last coins on a warm roll.|You have nothing left for bread. The smell will have to do.}
// -> END finishes the story.
-> END

// That's the basics! Start your own story with New project, or open Help
// for the full ink guide. You can reopen or reset this tutorial from Help.
