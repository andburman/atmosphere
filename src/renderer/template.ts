import type {
  DocumentNode,
  DefinitionNode,
  PageNode,
  ComponentNode,
  SlotNode,
  StatementNode,
  ValueNode,
  NamedArgNode,
} from "../parser/types";

const MAX_EXPANSION_DEPTH = 10;

export interface ExpandError {
  message: string;
  componentName: string;
}

export interface ExpandResult {
  document: DocumentNode;
  errors: ExpandError[];
}

/**
 * Expand all Define/Use templates in a parsed document.
 * Returns a new document where every use of a defined component
 * is replaced with its expanded body (params substituted, Slots filled).
 * Definitions are consumed — they don't appear in the output.
 */
export function expandTemplates(doc: DocumentNode): ExpandResult {
  const defs = new Map<string, DefinitionNode>();
  const errors: ExpandError[] = [];

  for (const def of doc.definitions) {
    defs.set(def.name, def);
  }

  const pages: PageNode[] = doc.pages.map((page) => ({
    ...page,
    children: expandStatements(page.children, defs, errors, 0),
  }));

  return {
    document: {
      ...doc,
      definitions: [], // consumed
      pages,
    },
    errors,
  };
}

function expandStatements(
  stmts: StatementNode[],
  defs: Map<string, DefinitionNode>,
  errors: ExpandError[],
  depth: number
): StatementNode[] {
  return stmts.flatMap((stmt) => {
    if (stmt.type === "Comment") return [stmt];
    if (stmt.type === "Slot") return [stmt]; // Slots only relevant inside Define bodies
    if (stmt.type === "Component") {
      return expandComponentUsage(stmt, defs, errors, depth);
    }
    return [stmt];
  });
}

function expandComponentUsage(
  comp: ComponentNode,
  defs: Map<string, DefinitionNode>,
  errors: ExpandError[],
  depth: number
): StatementNode[] {
  const def = defs.get(comp.name);

  if (!def) {
    // Not a defined component — recurse into children
    return [
      {
        ...comp,
        children: expandStatements(comp.children, defs, errors, depth),
      },
    ];
  }

  // This is a Use of a Define
  if (depth >= MAX_EXPANSION_DEPTH) {
    errors.push({
      message: `Maximum template expansion depth (${MAX_EXPANSION_DEPTH}) exceeded for "${comp.name}" — possible recursion`,
      componentName: comp.name,
    });
    return [];
  }

  // Build parameter map: param name → value
  const paramMap = buildParamMap(def, comp);

  // Clone definition body with substituted params
  const expandedChildren = comp.children.length > 0
    ? expandStatements(comp.children, defs, errors, depth)
    : null;

  const expandedBody = substituteBody(
    def.body,
    paramMap,
    expandedChildren,
    defs,
    errors,
    depth + 1
  );

  return expandedBody;
}

/**
 * Build a map from param name → ValueNode by matching
 * positional and named args against the definition's params.
 */
function buildParamMap(
  def: DefinitionNode,
  comp: ComponentNode
): Map<string, ValueNode> {
  const map = new Map<string, ValueNode>();

  // First: apply defaults
  for (const param of def.params) {
    if (param.defaultValue !== null) {
      map.set(param.name, param.defaultValue);
    }
  }

  // Second: apply positional args (map to params in order)
  for (let i = 0; i < comp.positionalArgs.length && i < def.params.length; i++) {
    map.set(def.params[i].name, comp.positionalArgs[i]);
  }

  // Third: apply named args (override by name)
  for (const arg of comp.namedArgs) {
    map.set(arg.name, arg.value);
  }

  return map;
}

/**
 * Clone and substitute a definition body:
 * - Replace $param refs with values from paramMap
 * - Replace Slot nodes with the provided children (or keep defaults)
 * - Recursively expand any nested Define/Use
 */
function substituteBody(
  body: StatementNode[],
  paramMap: Map<string, ValueNode>,
  slotChildren: StatementNode[] | null,
  defs: Map<string, DefinitionNode>,
  errors: ExpandError[],
  depth: number
): StatementNode[] {
  return body.flatMap((stmt): StatementNode[] => {
    if (stmt.type === "Comment") return [stmt];

    if (stmt.type === "Slot") {
      return resolveSlot(stmt, slotChildren, paramMap, defs, errors, depth);
    }

    if (stmt.type === "Component") {
      const substituted = substituteComponent(stmt, paramMap);
      // Check if this substituted component is itself a Define usage
      const def = defs.get(substituted.name);
      if (def) {
        return expandComponentUsage(substituted, defs, errors, depth);
      }
      // Regular component — recurse into children
      return [
        {
          ...substituted,
          children: substituteBody(
            substituted.children,
            paramMap,
            slotChildren,
            defs,
            errors,
            depth
          ),
        },
      ];
    }

    return [stmt];
  });
}

function resolveSlot(
  slot: SlotNode,
  slotChildren: StatementNode[] | null,
  paramMap: Map<string, ValueNode>,
  defs: Map<string, DefinitionNode>,
  errors: ExpandError[],
  depth: number
): StatementNode[] {
  if (slotChildren !== null) {
    // Use site provided children — replace Slot
    return slotChildren;
  }
  if (slot.defaultContent.length > 0) {
    // Use Slot's default content
    return substituteBody(
      slot.defaultContent,
      paramMap,
      null,
      defs,
      errors,
      depth
    );
  }
  // No children and no default — Slot disappears
  return [];
}

/**
 * Substitute $param references in a component's args.
 */
function substituteComponent(
  comp: ComponentNode,
  paramMap: Map<string, ValueNode>
): ComponentNode {
  return {
    ...comp,
    positionalArgs: comp.positionalArgs.map((arg) =>
      substituteValue(arg, paramMap)
    ),
    namedArgs: comp.namedArgs.map((arg) => substituteNamedArg(arg, paramMap)),
    // Children are handled by the caller
    children: comp.children,
  };
}

function substituteNamedArg(
  arg: NamedArgNode,
  paramMap: Map<string, ValueNode>
): NamedArgNode {
  return {
    ...arg,
    value: substituteValue(arg.value, paramMap),
  };
}

function substituteValue(
  value: ValueNode,
  paramMap: Map<string, ValueNode>
): ValueNode {
  if (value.type === "ParamRef") {
    const resolved = paramMap.get(value.name);
    if (resolved) {
      return resolved;
    }
    // Unresolved param ref — convert to empty string
    return {
      type: "String",
      value: "",
      span: value.span,
    };
  }

  if (value.type === "Array") {
    return {
      ...value,
      elements: value.elements.map((el) => substituteValue(el, paramMap)),
    };
  }

  return value;
}
