# Atmosphere DSL — Agent Writing Guide

You are generating wireframes in the Atmosphere DSL (.atmos format). This guide covers the grammar, component library, and common patterns.

## Quick Start

```
Page "Screen Name" (frame: phone) {
  Stack(padding: 24, gap: 16) {
    Heading "Title" (level: 2)
    Text "Description" (color: muted)
    Button "Action" (variant: primary, width: fill)
  }
}
```

## Document Structure

```
// 1. Definitions (optional, before pages)
Define MyComponent(param1, param2: default) {
  // template body using $param1, $param2
  Slot  // where children go
}

// 2. Pages
Page "Title" (frame: browser) {
  // components here
}
```

All `Define` blocks must appear before the first `Page`.

## Device Frames

```
Page "Login" (frame: phone)     // 390x844 mobile
Page "Dashboard" (frame: browser)  // 1100px desktop with browser chrome
Page "iPad" (frame: tablet)     // 820x1180 tablet
Page "Freeform"                 // no frame, content-sized
```

## Layout Primitives

| Component | Description | Key Props |
|-----------|-------------|-----------|
| `Stack` | Vertical flex column | `gap`, `padding`, `align`, `width`, `height` |
| `Row` | Horizontal flex row | `gap`, `padding`, `align`, `justify`, `width` |
| `Center` | Centers children both axes | `padding` |
| `Grid` | CSS grid | `cols`, `gap`, `padding` |
| `Spacer` | Fixed or flex space | `height` (in Stack), `width` (in Row), `height: fill` or `width: fill` for flex |
| `Divider` | Horizontal line | — |

### Layout Examples

```
// Sidebar + content
Row(gap: 0) {
  Sidebar(width: 240) { ... }
  Stack(width: fill) { ... }
}

// Header with spacer push
Row(padding: 16, align: center) {
  Heading "Title" (level: 3)
  Spacer(width: fill)
  Button "Action"
}

// Card grid
Grid(cols: 3, gap: 16) {
  Card { ... }
  Card { ... }
  Card { ... }
}
```

## Typography

```
Heading "Page Title" (level: 1)       // 28px bold
Heading "Section" (level: 2)          // 22px bold
Heading "Subsection" (level: 3)       // 18px semibold
Heading "Small Heading" (level: 4)    // 15px semibold

Text "Body text" (size: md)           // sizes: xs, sm, md, lg, xl
Text "Bold text" (weight: bold)       // weights: bold, semibold
Text "Muted" (color: muted)           // colors: muted, secondary, success, warning, danger, accent

Link "Click here"
```

## Buttons

```
Button "Primary Action"                           // default primary
Button "Secondary" (variant: secondary)
Button "Outlined" (variant: outlined)
Button "Ghost" (variant: ghost)
Button "Delete" (variant: danger)
Button "Full Width" (variant: primary, width: fill)
Button "Small" (size: sm)
Button "Large" (size: lg)

IconButton "settings"                              // 36px icon button
IconButton "add" (variant: primary)
IconButton "menu" (variant: ghost)
```

## Inputs

```
Input(label: "Email", placeholder: "you@example.com", type: email)
Input(label: "Password", placeholder: "••••••••", type: password)
Input(placeholder: "Search...", type: search, width: 240)

Textarea(placeholder: "Write a message...")
Select(placeholder: "Choose option...")

Toggle(value: true)
Checkbox "Remember me" (checked: true)
Radio "Option A" (selected: true)
Radio "Option B"
```

## Containers

```
Card(padding: 20) { ... }
Card(title: "Section Title") { ... }

Modal(title: "Confirm Action") {
  Text "Are you sure?"
  Row(gap: 8) {
    Button "Cancel" (variant: secondary)
    Button "Confirm" (variant: danger)
  }
}
```

## Navigation

```
Navbar {
  Row(padding: 16, align: center) {
    Heading "App" (level: 3)
    Spacer(width: fill)
    Button "Sign In" (variant: ghost)
  }
}

Sidebar(width: 240) {
  Stack(padding: 16, gap: 4) {
    Link "Dashboard" (icon: "home", active: true)
    Link "Settings" (icon: "settings")
  }
}

Tabs {
  Tab "Overview" (active: true)
  Tab "Details"
  Tab "Settings"
}

// Mobile bottom tab bar
TabBar {
  TabBarItem "Home" (active: true)
  TabBarItem "Search"
  TabBarItem "Profile"
}

Breadcrumbs "Home / Products / Detail"
```

## Data Display

```
Avatar(size: 32, name: "Jane Doe")    // shows "JD", sizes: 24, 32, 40, 80
Badge "Active" (variant: success)      // variants: success, warning, danger
Icon "settings" (size: sm)             // sizes: sm (16px), default (20px), lg (32px), xl (48px)
Progress(value: 75, max: 100)
Image(width: fill, height: 200, alt: "Product photo")

Table(
  columns: ["Name", "Email", "Role", "Status"],
  rows: 5
)
```

## Values & Properties

```
// Numbers (pixels)
width: 200, height: 400, gap: 16, padding: 24

// Percentages
width: 50%

// Keywords
width: fill    // flex: 1
align: center  // center, start, end, stretch
justify: between  // center, end, between, around

// Strings
placeholder: "Type here...", title: "My Card"

// Booleans
active: true, checked: false

// Enums (unquoted)
variant: primary, size: lg, type: password, color: muted

// Arrays
columns: ["Name", "Email", "Role"]
```

## Define / Use (Reusable Components)

### Defining

```
Define ProductCard(name, price, rating) {
  Card(padding: 0) {
    Stack {
      Image(width: fill, height: 180, alt: $name)
      Stack(padding: 12, gap: 4) {
        Text $name (weight: bold)
        Text $price (size: lg)
        Text $rating (size: sm, color: muted)
      }
    }
  }
}
```

### Using

```
// Positional args
ProductCard("Widget", "$99", "★★★★☆")

// Named args
ProductCard(name: "Widget", price: "$99", rating: "★★★★☆")
```

### Parameters with Defaults

```
Define StatCard(label, value, color: muted) {
  Card(padding: 20) {
    Text $label (size: sm, color: $color)
    Heading $value (level: 2)
    Slot
  }
}

// Uses default color
StatCard("Revenue", "$45K")

// Override color + provide children via Slot
StatCard("Growth", "+20%", color: success) {
  Progress(value: 80, max: 100)
}
```

### Slot

`Slot` marks where children from the usage site are injected:

```
Define Wrapper(title) {
  Card {
    Heading $title (level: 3)
    Divider
    Slot {
      Text "No content" (color: muted)  // default if no children
    }
  }
}

// Children replace the Slot
Wrapper("Settings") {
  Toggle(value: true)
  Text "Enable notifications"
}

// No children — Slot shows default content
Wrapper("Empty Section")
```

## Prototyping (navigateTo)

Add `navigateTo: "Page Name"` to any clickable component to create page-to-page navigation:

```
Page "Login" (frame: phone) {
  Stack(padding: 24, gap: 16) {
    Input(label: "Email", placeholder: "you@example.com")
    Input(label: "Password", type: password)
    Button "Sign In" (variant: primary, width: fill, navigateTo: "Dashboard")
    Link "Forgot password?" (navigateTo: "Reset Password")
  }
}

Page "Dashboard" (frame: phone) {
  Stack(padding: 24, gap: 16) {
    Heading "Welcome" (level: 2)
    Card(navigateTo: "Detail") {
      Text "Click this card to navigate"
    }
  }
}
```

In **Preview mode** (toggle via toolbar button), clicking components with `navigateTo` switches to the target page. Works on Button, Link, Card, or any component.

## Common Patterns

### Login Screen

```
Page "Login" (frame: phone) {
  Stack(padding: 24, gap: 0) {
    Spacer(height: 80)
    Center { Heading "Welcome Back" (level: 2) }
    Center { Text "Sign in to continue" (color: muted) }
    Spacer(height: 32)
    Stack(gap: 16) {
      Input(label: "Email", placeholder: "you@example.com", type: email)
      Input(label: "Password", placeholder: "Enter password", type: password)
    }
    Spacer(height: 24)
    Button "Sign In" (variant: primary, size: lg, width: fill)
  }
}
```

### Dashboard Layout

```
Page "Dashboard" (frame: browser) {
  Row(gap: 0) {
    Sidebar(width: 240) {
      Stack(padding: 16, gap: 4) {
        Heading "App" (level: 4)
        Link "Dashboard" (icon: "home", active: true)
        Link "Settings" (icon: "settings")
      }
    }
    Stack(width: fill) {
      Navbar {
        Row(padding: 16, align: center) {
          Heading "Dashboard" (level: 3)
          Spacer(width: fill)
          Input(placeholder: "Search...", type: search, width: 240)
        }
      }
      Stack(padding: 24, gap: 16) {
        Row(gap: 16) {
          Card(width: fill) { Text "Stat 1" }
          Card(width: fill) { Text "Stat 2" }
          Card(width: fill) { Text "Stat 3" }
        }
        Card(title: "Data Table") {
          Table(columns: ["Name", "Email", "Status"], rows: 5)
        }
      }
    }
  }
}
```

### Settings Page

```
Page "Settings" (frame: browser) {
  Stack(padding: 32, gap: 24) {
    Heading "Settings" (level: 2)
    Card(title: "Profile") {
      Stack(gap: 16) {
        Row(gap: 16) {
          Avatar(size: 80, name: "John Doe")
          Stack(gap: 8) {
            Input(label: "Name", placeholder: "John Doe")
            Input(label: "Email", placeholder: "john@example.com", type: email)
          }
        }
        Button "Save Changes"
      }
    }
    Card(title: "Notifications") {
      Stack(gap: 12) {
        Row(align: center) {
          Text "Email notifications"
          Spacer(width: fill)
          Toggle(value: true)
        }
        Row(align: center) {
          Text "Push notifications"
          Spacer(width: fill)
          Toggle(value: false)
        }
      }
    }
  }
}
```

### E-commerce Product Grid

```
Define ProductCard(name, price, rating) {
  Card(padding: 0) {
    Stack {
      Image(width: fill, height: 180, alt: $name)
      Stack(padding: 12, gap: 4) {
        Text $name (weight: bold)
        Text $price (size: lg)
        Text $rating (size: sm, color: muted)
      }
    }
  }
}

Page "Products" (frame: browser) {
  Stack(padding: 24, gap: 16) {
    Heading "Products" (level: 2)
    Grid(cols: 4, gap: 16) {
      ProductCard("Item A", "$99", "★★★★☆ (120)")
      ProductCard("Item B", "$149", "★★★★★ (89)")
      ProductCard("Item C", "$79", "★★★☆☆ (45)")
      ProductCard("Item D", "$199", "★★★★☆ (230)")
    }
  }
}
```

### Mobile App with Tab Bar

```
Page "Home" (frame: phone) {
  Stack(gap: 0, height: fill) {
    Navbar {
      Row(padding: 16, align: center) {
        Heading "Feed" (level: 3)
        Spacer(width: fill)
        IconButton "bell" (variant: ghost)
      }
    }
    Stack(padding: 16, gap: 12) {
      // content here
    }
    Spacer(height: fill)
    TabBar {
      TabBarItem "Home" (active: true)
      TabBarItem "Search"
      TabBarItem "Cart"
      TabBarItem "Profile"
    }
  }
}
```

## Tips

- Use `Define` for any pattern repeated 3+ times
- Use `Spacer(height: fill)` or `Spacer(width: fill)` to push content apart
- Use `width: fill` on components to make them fill available space
- Use `Row(gap: 0)` with `Sidebar` + `Stack(width: fill)` for sidebar layouts
- Comments with `//` help annotate sections
- Keep wireframes focused — one concept per Page
- Multi-page documents work: just add more `Page` blocks
