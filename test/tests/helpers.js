var makeDom = require("../utils").makeDom;
var helpers = require("../..");
var assert = require("assert");

// Creates a detached element, as `new Element(name, {})` does in domhandler.
function makeElement(name) {
	return {
		type: "tag",
		name: name,
		attribs: {},
		children: [],
		parent: null,
		prev: null,
		next: null
	};
}

// Creates `count` distinct detached elements.
function makeElements(name, count) {
	var elements = [];
	for (var i = 0; i < count; i++) {
		elements.push(makeElement(name));
	}
	return elements;
}

// Counts array reads to detect repeated membership scans.
//
// @argument {Array} nodes Nodes to instrument.
//
// @returns {Array} the instrumented array and a function returning its read
//          count.
function countReads(nodes) {
	var reads = 0;
	var proxy = new Proxy(nodes, {
		get: function(target, property, receiver) {
			reads++;
			return Reflect.get(target, property, receiver);
		}
	});
	return [proxy, function() {
		return reads;
	}];
}

// Counts how many elements the array search, splice and unshift methods may
// visit while running `fn`, to detect a linear scan or shift of the array for
// every node.
//
// @argument {Function} fn Function to run.
//
// @returns {Number} the summed length of every array searched, spliced or
//          unshifted.
function countScans(fn) {
	var originals = {};
	var scanned = 0;
	["indexOf", "lastIndexOf", "includes", "splice", "unshift"].forEach(function(name) {
		var original = Array.prototype[name];
		if (typeof original !== "function") {
			return;
		}
		originals[name] = original;
		Array.prototype[name] = function() {
			scanned += this.length;
			return original.apply(this, arguments);
		};
	});
	try {
		fn();
	} finally {
		Object.keys(originals).forEach(function(name) {
			Array.prototype[name] = originals[name];
		});
	}
	return scanned;
}

// Asserts that `actual` holds exactly the nodes of `expected`, in order.
function assertSameNodes(actual, expected) {
	assert.equal(actual.length, expected.length);
	for (var i = 0; i < expected.length; i++) {
		assert.strictEqual(actual[i], expected[i]);
	}
}

describe("helpers", function() {
	describe("removeSubsets", function() {
		var removeSubsets = helpers.removeSubsets;

		it("does not repeatedly walk shared ancestors", function() {
			var reads = 0;
			var parent = makeElement("div");
			var leaves = makeElements("p", 1000);
			var depth, i, matches, count;

			function withCountedParent(ancestor) {
				var node = makeElement("div");
				Object.defineProperty(node, "parent", {
					get: function() {
						reads++;
						return ancestor;
					}
				});
				return node;
			}

			for (depth = 0; depth < 1000; depth++) {
				parent = withCountedParent(parent);
			}
			for (i = 0; i < leaves.length; i++) {
				leaves[i].parent = parent;
			}

			matches = removeSubsets(leaves.slice());
			count = reads;

			assertSameNodes(matches, leaves);
			assert.ok(count < 3000, "walked " + count + " ancestors");
		});

		var dom = makeDom("<div><p><span></span></p><p></p></div>")[0];

		it("leaves an unchanged input untouched", function() {
			var nodes = Object.freeze([dom.children[0], dom.children[1]]);
			assert.strictEqual(removeSubsets(nodes), nodes);
		});

		it("removes identical trees", function() {
			var matches = removeSubsets([dom, dom]);
			assert.equal(matches.length, 1);
		});

		it("Removes subsets found first", function() {
			var matches = removeSubsets([dom, dom.children[0].children[0]]);
			assert.equal(matches.length, 1);
		});

		it("Removes subsets found last", function() {
			var matches = removeSubsets([dom.children[0], dom]);
			assert.equal(matches.length, 1);
		});

		it("Does not remove unique trees", function() {
			var matches = removeSubsets([dom.children[0], dom.children[1]]);
			assert.equal(matches.length, 2);
		});

		it("Keeps the first occurrence of duplicates", function() {
			var first = dom.children[0], second = dom.children[1];
			var matches = removeSubsets([first, second, first]);
			assertSameNodes(matches, [first, second]);
		});

		it("Handles large arrays in linear time", function() {
			var divs = makeDom("<div><p></p></div>".repeat(500));
			var ps = divs.map(function(div) {
				return div.children[0];
			});
			var counted = countReads(ps.concat(divs, divs));
			var nodes = counted[0];
			var length = nodes.length;
			var matches = removeSubsets(nodes);
			var reads = counted[1]();

			assertSameNodes(matches, divs);
			assert.ok(reads < 10 * length, "read the array " + reads + " times");
		});
	});

	describe("compareDocumentPosition", function() {
		var compareDocumentPosition = helpers.compareDocumentPosition;
		var markup = "<div><p><span></span></p><a></a></div>";
		var dom = makeDom(markup)[0];
		var p = dom.children[0];
		var span = p.children[0];
		var a = dom.children[1];

		it("reports when the first node occurs before the second indirectly", function() {
			assert.equal(compareDocumentPosition(span, a), 2);
		});

		it("reports when the first node contains the second", function() {
			assert.equal(compareDocumentPosition(p, span), 10);
		});

		it("reports when the first node occurs after the second indirectly", function() {
			assert.equal(compareDocumentPosition(a, span), 4);
		});

		it("reports when the first node is contained by the second", function() {
			assert.equal(compareDocumentPosition(span, p), 20);
		});

		it("reports when the nodes belong to separate documents", function() {
			var other = makeDom(markup)[0].children[0].children[0];

			assert.equal(compareDocumentPosition(span, other), 1);
		});

		it("reports when the nodes are identical", function() {
			assert.equal(compareDocumentPosition(span, span), 0);
		});

		// Parses `depth` nested divs around `<p></p><a></a>`, and returns the
		// outermost div, the innermost div and the latter's two children.
		function makeDeepDom(depth) {
			var root = makeDom("<div>".repeat(depth) + "<p></p><a></a>")[0];
			var parent = root;
			while (parent.children[0].name === "div") {
				parent = parent.children[0];
			}
			return {
				root: root,
				parent: parent,
				first: parent.children[0],
				second: parent.children[1]
			};
		}

		it("reports the order of siblings below a deep chain of ancestors", function() {
			var deep = makeDeepDom(2000);

			assert.equal(compareDocumentPosition(deep.second, deep.first), 4);
			assert.equal(compareDocumentPosition(deep.first, deep.second), 2);
		});

		it("reports containment across a deep chain of ancestors", function() {
			var deep = makeDeepDom(2000);

			assert.equal(compareDocumentPosition(deep.root, deep.first), 10);
			assert.equal(compareDocumentPosition(deep.first, deep.root), 20);
			assert.equal(compareDocumentPosition(deep.parent, deep.second), 10);
			assert.equal(compareDocumentPosition(deep.second, deep.parent), 20);
		});

		it("reports nodes of separate deep documents as disconnected", function() {
			var deep = makeDeepDom(2000);
			var other = makeDeepDom(2000);

			assert.equal(compareDocumentPosition(deep.first, other.first), 1);
		});

		it("does not shift the ancestor chains once per ancestor", function() {
			var depth = 2000;
			var deep = makeDeepDom(depth);
			var position;
			var scanned = countScans(function() {
				position = compareDocumentPosition(deep.second, deep.first);
			});

			assert.equal(position, 4);
			assert.ok(scanned < 10 * depth, "scanned " + scanned + " elements");
		});
	});

	describe("uniqueSort", function() {
		var uniqueSort = helpers.uniqueSort;
		var dom, p, span, a;

		beforeEach(function() {
			dom = makeDom("<div><p><span></span></p><a></a></div>")[0];
			p = dom.children[0];
			span = p.children[0];
			a = dom.children[1];
		});

		it("leaves unique elements untouched", function() {
			assert.deepEqual(uniqueSort([p, a]), [p, a]);
		});

		it("removes duplicate elements", function() {
			assert.deepEqual(uniqueSort([p, a, p]), [p, a]);
		});

		it("sorts nodes in document order", function() {
			assert.deepEqual(uniqueSort([a, dom, span, p]), [dom, p, span, a]);
		});

		it("does not modify its input", function() {
			var nodes = [a, p, a];
			uniqueSort(nodes);
			assertSameNodes(nodes, [a, p, a]);
		});

		it("skips holes in sparse arrays", function() {
			var nodes = [];
			nodes[0] = makeElement("p");
			nodes[2] = makeElement("p");
			assert.equal(uniqueSort(nodes).length, 2);
		});

		it("keeps the first occurrence of duplicates", function() {
			// Detached nodes are not reordered, so the kept duplicate shows.
			var detached = makeElements("p", 3);
			var nodes = [detached[0], detached[1], detached[0], detached[2], detached[1]];
			assertSameNodes(uniqueSort(nodes), detached);
		});

		it("removes duplicates from large arrays in linear time", function() {
			var detached = makeElements("p", 1000);
			var counted = countReads(detached.concat(detached));
			var nodes = counted[0];
			var length = nodes.length;
			var unique = uniqueSort(nodes);
			var reads = counted[1]();

			assert.equal(unique.length, detached.length);
			assert.ok(reads < 10 * length, "read the array " + reads + " times");
		});

		it("does not scan the array for every duplicate", function() {
			var detached = makeElements("p", 1000);
			var nodes = detached.concat(detached);
			var unique;
			var scanned = countScans(function() {
				unique = uniqueSort(nodes);
			});

			assert.equal(unique.length, detached.length);
			assert.ok(scanned < 10 * nodes.length, "scanned " + scanned + " elements");
		});
	});
});
