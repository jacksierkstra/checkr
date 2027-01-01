import { Accepted, Name } from "@lib/xsd/checks/contentNames.js";
import { ContentState, startOf } from "@lib/xsd/checks/contentState.js";
import { ContentModel, Particle } from "@lib/xsd/checks/particles.js";

/** How much work a comparison may take: about a second. Each state with a name that fits counts as one, and a new state as more. */
const MAX_WORK = 1_000_000;
const WORK_PER_STATE = 10;

interface Step {
  leaf: Particle;
  node: Node;
  /** How many children like this one can be taken at once. */
  reach: number;
}

interface Node {
  id: number;
  state: ContentState;
  steps: Map<Name, Step | undefined>;
}

/** The states of a content model, each once. */
class States {
  private nodes = new Map<string, Node>();

  constructor(
    private model: ContentModel,
    private accepted: Accepted,
    private budget: { left: number },
  ) {}

  get start(): Node {
    return this.nodeOf(startOf(this.model));
  }

  private nodeOf(state: ContentState): Node {
    const { key } = state;
    let node = this.nodes.get(key);
    if (!node) {
      node = { id: this.nodes.size, state, steps: new Map() };
      this.nodes.set(key, node);
    }
    return node;
  }

  stepFrom(node: Node, name: Name): Step | undefined {
    if (!node.steps.has(name)) node.steps.set(name, this.stepsFrom(node, name, 1));
    return node.steps.get(name);
  }

  /** Takes as many children with a name at once. Undefined when one does not fit, or when nothing that follows could make it fit. */
  stepsFrom({ state }: Node, name: Name, times: number): Step | undefined {
    this.budget.left -= WORK_PER_STATE;
    const taken = state.take((leaf) => this.accepted.get(leaf)!.has(name), times);
    if (!taken?.state.canEnd) return undefined;
    return { leaf: taken.leaf, node: this.nodeOf(taken.state), reach: taken.reach };
  }

  forget({ state }: Node, leaves: Set<Particle>): Node {
    return this.nodeOf(state.forget(leaves));
  }
}

/** A state of the restriction with that of the base after the same children. */
type Pair = [Node, Node];

/**
 * Walks through a restriction and a base at once. Large values of maxOccurs take no time: it jumps to the last child that makes no
 * difference, because what fits with the fewest and with the most fits in between.
 */
export class ContentWalk {
  private own: States;
  private budget = { left: MAX_WORK };

  constructor(
    own: ContentModel,
    private accepted: Accepted,
    /** Whether the base validates an element in a way that the restriction keeps to. */
    private fits: (leaf: Particle, baseLeaf: Particle, name: Name) => boolean,
  ) {
    this.own = new States(own, accepted, this.budget);
  }

  /**
   * Whether the base accepts all that the restriction accepts. Undefined when that takes too much work to find out. It goes through the
   * names group by group: when both are an xs:all the order makes no difference, and the counts of a group are not needed after it.
   * Names that are not `compared` only move the restriction.
   */
  isWithin(
    base: ContentModel,
    groups: Name[][],
    compared = new Set(groups.flat()),
  ): boolean | undefined {
    const states = new States(base, this.accepted, this.budget);
    let pairs: Pair[] = [[this.own.start, states.start]];
    for (const group of groups) {
      const reached = this.pairsFrom(pairs, (pair) =>
        group.map((name) => this.next(pair, name, compared.has(name) ? states : undefined)),
      );
      if (typeof reached !== "object") return reached;
      const done = this.leavesFor(group);
      pairs = reached.map(([node, baseNode]) => [
        this.own.forget(node, done),
        states.forget(baseNode, done),
      ]);
    }
    return pairs.every(([node, baseNode]) => !node.state.isEnd || baseNode.state.isEnd);
  }

  /** All pairs that can come after these. False when the base does not go along, and undefined when there are too many. */
  private pairsFrom(
    pairs: Pair[],
    nextOf: (pair: Pair) => (Pair | "misfit" | undefined)[],
  ): Pair[] | false | undefined {
    const reached = new Map<string, Pair>();
    const add = (pair: Pair): void => {
      const key = pair.map(({ id }) => id).join();
      if (!reached.has(key)) reached.set(key, pair);
    };
    pairs.forEach(add);
    // What is added on the way comes up as well
    for (const pair of reached.values()) {
      for (const next of nextOf(pair)) {
        if (next === "misfit") return false;
        if (next) add(next);
      }
      if (this.budget.left < 0) return undefined;
    }
    return [...reached.values()];
  }

  /** The pair after a child, or several alike. Undefined when the restriction does not accept it. Without `states` the base stays. */
  private next([node, baseNode]: Pair, name: Name, states?: States): Pair | "misfit" | undefined {
    const step = this.own.stepFrom(node, name);
    if (!step) return undefined;
    this.budget.left--;
    const baseStep = states ? states.stepFrom(baseNode, name) : { ...step, node: baseNode };
    if (!baseStep || !this.fits(step.leaf, baseStep.leaf, name)) return "misfit";
    const reach = Math.min(step.reach, baseStep.reach);
    if (reach === 1 || reach === Infinity) return [step.node, baseStep.node];
    const last = this.own.stepsFrom(node, name, reach)!;
    return [last.node, states ? states.stepsFrom(baseNode, name, reach)!.node : baseNode];
  }

  /** The xs:elements that accept a name of a group. */
  private leavesFor(group: Name[]): Set<Particle> {
    const leaves = [...this.accepted].filter(
      ([{ kind }, names]) => kind === "element" && group.some((name) => names.has(name)),
    );
    return new Set(leaves.map(([leaf]) => leaf));
  }
}
