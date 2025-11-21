module.exports = function (plop) {
  function sanitizeName(input) {
    let name = String(input || "");
    name = name.trim();
    if (name.toLowerCase().startsWith("@locode/")) {
      name = name.slice("@locode/".length);
    }
    name = name.replace(/^@/, "");
    name = name.replace(/[\\/]/g, "-");
    name = name.replace(/\s+/g, "-");
    name = name.toLowerCase();
    name = name.replace(/[^a-z0-9-]/g, "-");
    name = name.replace(/-+/g, "-");
    name = name.replace(/^-+|-+$/g, "");
    return name;
  }

  plop.setGenerator("package", {
    description: "Create a new package in the monorepo",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "package name (without @locode/ prefix):",
        validate: (input) => {
          const s = sanitizeName(input);
          if (!s) return "请输入有效的包名";
          return true;
        },
      },
      {
        type: "input",
        name: "description",
        message: "package description:",
      },
    ],
    actions: function (data) {
      data.name = sanitizeName(data.name);
      return [
        {
          type: "add",
          path: "packages/{{name}}/package.json",
          templateFile: "plop-templates/package/package.json.hbs",
        },
        {
          type: "add",
          path: "packages/{{name}}/tsconfig.json",
          templateFile: "plop-templates/package/tsconfig.json.hbs",
        },
        {
          type: "add",
          path: "packages/{{name}}/README.md",
          templateFile: "plop-templates/package/README.md.hbs",
        },
        {
          type: "add",
          path: "packages/{{name}}/src/index.ts",
          templateFile: "plop-templates/package/src/index.ts.hbs",
        },
      ];
    },
  });
};
