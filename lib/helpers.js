// removeSubsets
// Given an array of nodes, remove any member that is contained by another.
exports.removeSubsets = function(nodes) {
	var length = nodes.length, kept = 0, idx, node, ancestor, walked, contained;

	// Membership is only ever tested against the nodes that were passed in, so
	// collect them up front. That replaces the `indexOf` scan run for every
	// ancestor of every node, which was quadratic, with a constant-time lookup.
	var members = new Set(nodes);
	// Nodes already considered, so that only the first occurrence is kept.
	var seen = new Set();
	// Ancestors already walked, and whether they are inside a member.
	var known = new Map();

	// Check if each node (or one of its ancestors) is already contained in the
	// array.
	for (idx = 0; idx < length; idx++) {
		node = nodes[idx];

		if (node) {
			// Remove the node if it is not unique.
			if (seen.has(node)) {
				continue;
			}
			seen.add(node);

			// Stop at the first ancestor that is a member, or whose answer is
			// already known, so shared ancestors are only walked once.
			ancestor = node.parent;
			while (ancestor && !members.has(ancestor) && !known.has(ancestor)) {
				ancestor = ancestor.parent;
			}
			contained = !!ancestor &&
				(members.has(ancestor) || known.get(ancestor) === true);
			for (walked = node.parent; walked && walked !== ancestor; walked = walked.parent) {
				known.set(walked, contained);
			}

			if (contained) {
				continue;
			}
		}

		// Compact the remaining nodes in place. Only write when the slot
		// changes, so an unchanged input is never written to.
		if (nodes[kept] !== node) {
			nodes[kept] = node;
		}
		kept++;
	}

	if (kept !== length) {
		nodes.length = kept;
	}
	return nodes;
};

// Source: http://dom.spec.whatwg.org/#dom-node-comparedocumentposition
var POSITION = {
	DISCONNECTED: 1,
	PRECEDING: 2,
	FOLLOWING: 4,
	CONTAINS: 8,
	CONTAINED_BY: 16
};

// Compare the position of one node against another node in any other document.
// The return value is a bitmask with the following values:
//
// document order:
// > There is an ordering, document order, defined on all the nodes in the
// > document corresponding to the order in which the first character of the
// > XML representation of each node occurs in the XML representation of the
// > document after expansion of general entities. Thus, the document element
// > node will be the first node. Element nodes occur before their children.
// > Thus, document order orders element nodes in order of the occurrence of
// > their start-tag in the XML (after expansion of entities). The attribute
// > nodes of an element occur after the element and before its children. The
// > relative order of attribute nodes is implementation-dependent./
// Source:
// http://www.w3.org/TR/DOM-Level-3-Core/glossary.html#dt-document-order
//
// @argument {Node} nodaA The first node to use in the comparison
// @argument {Node} nodeB The second node to use in the comparison
//
// @return {Number} A bitmask describing the input nodes' relative position.
//         See http://dom.spec.whatwg.org/#dom-node-comparedocumentposition for
//         a description of these values.
var comparePos = exports.compareDocumentPosition = function(nodeA, nodeB) {
	var aParents = [];
	var bParents = [];
	var current, sharedParent, siblings, aSibling, bSibling, idx;

	if (nodeA === nodeB) {
		return 0;
	}

	current = nodeA;
	while (current) {
		aParents.unshift(current);
		current = current.parent;
	}
	current = nodeB;
	while (current) {
		bParents.unshift(current);
		current = current.parent;
	}

	idx = 0;
	while (aParents[idx] === bParents[idx]) {
		idx++;
	}

	if (idx === 0) {
		return POSITION.DISCONNECTED;
	}

	sharedParent = aParents[idx - 1];
	siblings = sharedParent.children;
	aSibling = aParents[idx];
	bSibling = bParents[idx];

	if (siblings.indexOf(aSibling) > siblings.indexOf(bSibling)) {
		if (sharedParent === nodeB) {
			return POSITION.FOLLOWING | POSITION.CONTAINED_BY;
		}
		return POSITION.FOLLOWING;
	} else {
		if (sharedParent === nodeA) {
			return POSITION.PRECEDING | POSITION.CONTAINS;
		}
		return POSITION.PRECEDING;
	}
};

// Sort an array of nodes based on their relative position in the document and
// remove any duplicate nodes. If the array contains nodes that do not belong
// to the same document, sort order is unspecified.
//
// @argument {Array} nodes Array of DOM nodes
//
// @returns {Array} collection of unique nodes, sorted in document order
exports.uniqueSort = function(nodes) {
	var length = nodes.length, firstIndex = new Map(), idx, node;

	// Keep the first occurrence of each node. Recording where each one first
	// occurs makes this a single pass, instead of an `indexOf` scan and a
	// `splice` for every node. `filter` skips holes in a sparse array.
	for (idx = 0; idx < length; idx++) {
		if (idx in nodes) {
			node = nodes[idx];
			if (!firstIndex.has(node)) {
				firstIndex.set(node, idx);
			}
		}
	}
	nodes = nodes.filter(function(item, index) {
		return firstIndex.get(item) === index;
	});

	nodes.sort(function(a, b) {
		var relative = comparePos(a, b);
		if (relative & POSITION.PRECEDING) {
			return -1;
		} else if (relative & POSITION.FOLLOWING) {
			return 1;
		}
		return 0;
	});

	return nodes;
};
