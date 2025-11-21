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
    description: "在 monorepo 中创建新的 package",
    prompts: [
      {
        type: "input",
        name: "name",
        message: "请输入包名（不含 @locode/ 前缀）：",
        validate: (input) => {
          const s = sanitizeName(input);
          if (!s) return "请输入有效的包名";
          return true;
        },
      },
      {
        type: "input",
        name: "description",
        message: "请输入 package 描述：",
      },
    ],
    actions: function (data) {
      data.name = sanitizeName(data.name);
      return [
        function () {
          return "开始生成 package 结构…";
        },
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
        function () {
          return "生成完成：packages/" + data.name;
        },
      ];
    },
  });
};
