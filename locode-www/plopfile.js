module.exports = function (plop) {
  plop.setGenerator("package", {
    description: "Create a new package in the monorepo",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "package name (without @locode/ prefix):",
      },
      {
        type: "input",
        name: "description",
        message: "package description:",
      },
    ],
    actions: [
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
    ],
  });
};
