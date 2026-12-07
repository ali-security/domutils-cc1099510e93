var makeDom = require("../utils").makeDom;
var DomUtils = require("../..");
var assert = require("assert");

describe("stringify", function() {
	describe("getText", function() {
		var deeplyNested = makeDom(
			new Array(20001).join("<div>") + "a<br><!-- b --><script>c</script>"
		);

		it("Correctly renders the text content", function() {
			var dom = makeDom("<p> text <b>bold</b><br><!-- c --><![CDATA[d]]></p>");
			assert.equal(DomUtils.getText(dom), " text bold\n");
		});

		it("Handles deeply nested nodes", function() {
			assert.equal(DomUtils.getText(deeplyNested), "a\nc");
		});

		it("Handles a single node and empty lists", function() {
			assert.equal(DomUtils.getText(makeDom("x")[0]), "x");
			assert.equal(DomUtils.getText([]), "");
		});

		it("Skips holes in sparse arrays", function() {
			var nodes = makeDom("ab");
			var sparse = [];
			sparse[2] = nodes[0];
			assert.equal(DomUtils.getText(sparse), "ab");
		});

		it("Skips nodes appended while the text is read", function() {
			var text = { type: "text", data: "", parent: null };
			var bold = { type: "tag", name: "b", attribs: {}, children: [text], parent: null };
			var paragraph = {
				type: "tag", name: "p", attribs: {}, parent: null,
				children: [bold, { type: "text", data: "C", parent: null }]
			};
			Object.defineProperty(text, "data", {
				get: function() {
					bold.children.push({ type: "text", data: "B", parent: null });
					paragraph.children.push({ type: "text", data: "D", parent: null });
					return "A";
				}
			});
			assert.equal(DomUtils.getText(paragraph), "AC");
		});

		it("Handles wide child lists", function() {
			var dom = makeDom(new Array(3001).join("<i>x</i>"));
			assert.equal(DomUtils.getText(dom), new Array(3001).join("x"));
		});
	});
});
