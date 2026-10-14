package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.ontology.validation.ReferenceValidator;
import net.locode.platform.ontology.validation.SemanticGraphValidator;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * 校验器手工验证工具（非单元测试，直接 main 运行）：
 * 用 locode-platform-core/src/test/resources/ontology/fixtures 三份 fixture 验证三个校验器的诊断输出。
 * 预期：minimal 无 error；typical 只有 inferred/未引用类提示；
 * error 结构违规被 DefinitionSchemaValidator 全部报出。
 */
public class OntologyValidatorManualTest {

    public static void main(String[] args) throws IOException {
        Path fixtureDir = Path.of("locode-platform-core/src/test/resources/ontology/fixtures");
        run(fixtureDir.resolve("ontology-minimal.json"));
        run(fixtureDir.resolve("ontology-typical.json"));
        run(fixtureDir.resolve("ontology-error.json"));
    }

    private static void run(Path file) throws IOException {
        JSONObject definition = JSON.parseObject(Files.readString(file));
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        diagnostics.addAll(new DefinitionSchemaValidator().validate(definition));
        diagnostics.addAll(new ReferenceValidator().validate(definition));
        diagnostics.addAll(new SemanticGraphValidator().validate(definition));
        diagnostics.sort((a, b) -> {
            int severityOrder = severityOrder(a) - severityOrder(b);
            return severityOrder != 0 ? severityOrder : a.getCode().compareTo(b.getCode());
        });
        System.out.println("=== " + file.getFileName() + " ===");
        if (diagnostics.isEmpty()) {
            System.out.println("  (无诊断)");
        }
        for (OntologyDiagnostic d : diagnostics) {
            System.out.println("  [" + d.getSeverity() + "] " + d.getCode() + " "
                    + d.getPath() + " - " + d.getMessage());
        }
    }

    private static int severityOrder(OntologyDiagnostic d) {
        return switch (d.getSeverity()) {
            case OntologyDiagnostic.SEVERITY_ERROR -> 0;
            case OntologyDiagnostic.SEVERITY_WARNING -> 1;
            default -> 2;
        };
    }
}
